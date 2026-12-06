import {
  ArrowUpDown,
  Award,
  BadgePercent,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Footprints,
  Glasses,
  Heart,
  LayoutGrid,
  List,
  Share2,
  Shirt,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  Tag,
  ThumbsUp,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { formatMoney } from '../api';
import type { Category, Coupon, Offer, PincodeInfo, Product } from '../types';
import { FashionImage, NimoWordmark } from './BrandMark';

interface StorefrontViewProps {
  categories: Category[];
  products: Product[];
  offers: Offer[];
  coupons: Coupon[];
  recentlyViewed: Product[];
  wishlistIds: Set<number>;
  selectedCategory: string;
  searchQuery: string;
  pincodeInfo: PincodeInfo | null;
  onSelectCategory: (slug: string) => void;
  onClearSearch: () => void;
  onSelectProduct: (product: Product) => void;
  onQuickAddToCart: (product: Product) => void;
  onToggleWishlist: (productId: number) => void;
  onToggleProductLike: (productId: number) => void;
  onNavigateTab: (tab: 'shop' | 'categories' | 'reels' | 'wheel' | 'membership' | 'account' | 'support') => void;
  onOpenLocationModal: () => void;
  onNotify?: (msg: string) => void;
}

function getCategoryIcon(slug: string) {
  switch (slug) {
    case 'shirts':
      return Shirt;
    case 't-shirts':
      return Sparkles;
    case 'jeans':
    case 'pants':
      return Tag;
    case 'shoes':
      return Footprints;
    case 'accessories':
      return Glasses;
    default:
      return LayoutGrid;
  }
}

export function StorefrontView({
  categories,
  products,
  offers,
  coupons,
  recentlyViewed,
  wishlistIds,
  selectedCategory,
  searchQuery,
  pincodeInfo,
  onSelectCategory,
  onClearSearch,
  onSelectProduct,
  onQuickAddToCart,
  onToggleWishlist,
  onToggleProductLike,
  onNavigateTab,
  onOpenLocationModal,
  onNotify,
}: StorefrontViewProps) {
  const [sortBy, setSortBy] = useState<'featured' | 'newest' | 'price_asc' | 'price_desc' | 'rating'>('featured');
  const [selectedSize, setSelectedSize] = useState<string>('all');
  const [maxPrice, setMaxPrice] = useState<string>('all');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [shelfTab, setShelfTab] = useState<'deals' | 'trending' | 'bestsellers'>('deals');
  const [slideIdx, setSlideIdx] = useState(0);

  const bannerSlides = useMemo(() => {
    const withImg = offers.filter((o) => o.banner_image);
    return withImg.length > 0 ? withImg : offers;
  }, [offers]);

  useEffect(() => {
    if (bannerSlides.length <= 1) return;
    const timer = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % bannerSlides.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [bannerSlides.length]);

  const currentSlide = bannerSlides[slideIdx % Math.max(1, bannerSlides.length)] || null;

  const availableSizes = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      for (const s of p.sizes) set.add(s);
    }
    return Array.from(set);
  }, [products]);

  const dealProducts = useMemo(
    () =>
      products
        .filter((p) => p.discount_pct > 0)
        .sort((a, b) => b.discount_pct - a.discount_pct)
        .slice(0, 6),
    [products]
  );

  const trendingProducts = useMemo(
    () => products.filter((p) => p.is_trending).slice(0, 6),
    [products]
  );

  const bestSellerProducts = useMemo(
    () => products.filter((p) => p.is_best_seller).slice(0, 6),
    [products]
  );

  const recommendedProducts = useMemo(() => {
    const rvCategoryIds = new Set(recentlyViewed.map((r) => r.category_id));
    const rvProductIds = new Set(recentlyViewed.map((r) => r.id));
    const pool = products.filter((p) => !rvProductIds.has(p.id));
    const preferred =
      rvCategoryIds.size > 0 ? pool.filter((p) => rvCategoryIds.has(p.category_id)) : pool;
    const combined = preferred.length >= 4 ? preferred : [...preferred, ...pool.filter((p) => !preferred.includes(p))];
    return combined.slice(0, 4);
  }, [products, recentlyViewed]);

  const activeShelfProducts =
    shelfTab === 'deals'
      ? dealProducts
      : shelfTab === 'trending'
      ? trendingProducts
      : bestSellerProducts;

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = products.filter((p) => {
      if (selectedCategory !== 'all' && p.category_slug !== selectedCategory) return false;
      if (inStockOnly && p.stock <= 0) return false;
      if (selectedSize !== 'all' && !p.sizes.includes(selectedSize)) return false;
      if (maxPrice !== 'all' && p.price > Number(maxPrice)) return false;
      if (q) {
        const hay = `${p.name} ${p.brand} ${p.description} ${p.category_name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list = [...list].sort((a, b) => {
      switch (sortBy) {
        case 'newest':
          return Number(b.is_new_arrival) - Number(a.is_new_arrival) || b.id - a.id;
        case 'price_asc':
          return a.price - b.price;
        case 'price_desc':
          return b.price - a.price;
        case 'rating':
          return b.avg_rating - a.avg_rating || b.review_count - a.review_count;
        default:
          return Number(b.is_featured) - Number(a.is_featured) || b.id - a.id;
      }
    });

    return list;
  }, [products, selectedCategory, searchQuery, sortBy, selectedSize, maxPrice, inStockOnly]);

  const scrollToCatalog = () => {
    document.getElementById('nimo-catalog')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleShareProduct = async (product: Product) => {
    const url = `${window.location.origin}/?product=${encodeURIComponent(product.slug)}`;
    const text = `${product.name} (${formatMoney(product.price)}) on NIMO FASHION`;
    if (navigator.share) {
      try {
        await navigator.share({ title: product.name, text, url });
        onNotify?.('Product link shared!');
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      onNotify?.(`Product link copied: ${product.name}`);
    } catch {
      onNotify?.(`Product link: ${url}`);
    }
  };

  const isFilteredView = Boolean(searchQuery.trim()) || selectedCategory !== 'all';

  return (
    <div className="space-y-4 pb-8">
      {/* 1. Horizontal Category Icon Strip */}
      <section className="bg-white border-b border-[#E4E7ED]">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-3">
          <div className="flex items-center gap-3 sm:gap-6 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => {
                onSelectCategory('all');
                scrollToCatalog();
              }}
              className={`flex flex-col items-center gap-1.5 min-w-[68px] py-1.5 px-2 rounded-lg transition-colors shrink-0 cursor-pointer ${
                selectedCategory === 'all'
                  ? 'bg-[#EFF5FF] text-[#2874F0]'
                  : 'text-[#4B5563] hover:text-[#2874F0]'
              }`}
            >
              <span
                className={`w-10 h-10 rounded-full flex items-center justify-center ${
                  selectedCategory === 'all' ? 'bg-[#2874F0] text-white' : 'bg-[#F1F3F6] text-[#212121]'
                }`}
              >
                <LayoutGrid className="w-5 h-5" />
              </span>
              <span className="text-xs font-medium whitespace-nowrap">All Styles</span>
            </button>

            {categories.map((cat) => {
              const Icon = getCategoryIcon(cat.slug);
              const active = selectedCategory === cat.slug;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    onSelectCategory(cat.slug);
                    scrollToCatalog();
                  }}
                  className={`flex flex-col items-center gap-1.5 min-w-[68px] py-1.5 px-2 rounded-lg transition-colors shrink-0 cursor-pointer ${
                    active ? 'bg-[#EFF5FF] text-[#2874F0]' : 'text-[#4B5563] hover:text-[#2874F0]'
                  }`}
                >
                  <span
                    className={`w-10 h-10 rounded-full flex items-center justify-center ${
                      active ? 'bg-[#2874F0] text-white' : 'bg-[#F1F3F6] text-[#212121]'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </span>
                  <span className="text-xs font-medium whitespace-nowrap">{cat.name}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => onNavigateTab('reels')}
              className="flex flex-col items-center gap-1.5 min-w-[68px] py-1.5 px-2 rounded-lg text-[#4B5563] hover:text-[#2874F0] shrink-0 cursor-pointer"
            >
              <span className="w-10 h-10 rounded-full bg-[#F1F3F6] text-[#2874F0] flex items-center justify-center">
                <Clapperboard className="w-5 h-5" />
              </span>
              <span className="text-xs font-medium whitespace-nowrap">Reels</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('wheel')}
              className="flex flex-col items-center gap-1.5 min-w-[74px] py-1.5 px-2 rounded-lg text-[#4B5563] hover:text-[#2874F0] shrink-0 cursor-pointer"
            >
              <span className="w-10 h-10 rounded-full bg-[#FFF7ED] text-[#FB641B] flex items-center justify-center">
                <BadgePercent className="w-5 h-5" />
              </span>
              <span className="text-xs font-medium whitespace-nowrap">Lucky Wheel</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('membership')}
              className="flex flex-col items-center gap-1.5 min-w-[74px] py-1.5 px-2 rounded-lg text-[#4B5563] hover:text-[#2874F0] shrink-0 cursor-pointer"
            >
              <span className="w-10 h-10 rounded-full bg-[#F1F3F6] text-[#212121] flex items-center justify-center">
                <Award className="w-5 h-5" />
              </span>
              <span className="text-xs font-medium whitespace-nowrap">Membership</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. Promotional Banner Carousel (hidden if actively searching) */}
      {!isFilteredView && currentSlide && (
        <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          <div className="relative bg-white border border-[#E4E7ED] rounded-lg overflow-hidden shadow-xs">
            <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
              <div className="lg:col-span-5 bg-gradient-to-br from-[#2874F0] to-[#1A56C4] text-white p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div className="inline-block bg-[#111111]/90 px-3 py-1.5 rounded-md border border-[#FACC15]/50">
                    <NimoWordmark compact variant="light" />
                  </div>
                  <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#DBEAFE]">
                    {currentSlide.badge_text || 'NIMO SEASONAL OFFER'}
                    {currentSlide.discount_pct > 0 ? ` · UP TO ${currentSlide.discount_pct}% OFF` : ''}
                  </p>
                  <h1 className="font-display text-2xl sm:text-4xl font-bold leading-tight text-balance">
                    {currentSlide.title}
                  </h1>
                  <p className="text-sm text-[#E0ECFF] leading-relaxed">{currentSlide.subtitle}</p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (currentSlide.category_slug) onSelectCategory(currentSlide.category_slug);
                      scrollToCatalog();
                    }}
                    className="px-5 py-2.5 bg-[#FF9F00] text-[#111827] text-xs sm:text-sm font-bold rounded-sm hover:bg-[#F59E0B] transition-colors cursor-pointer"
                  >
                    Shop Deals Now
                  </button>
                  <button
                    type="button"
                    onClick={onOpenLocationModal}
                    className="px-4 py-2.5 bg-white/15 text-white text-xs font-medium rounded-sm hover:bg-white/25 transition-colors cursor-pointer"
                  >
                    {pincodeInfo ? `Delivering to ${pincodeInfo.pincode} (${pincodeInfo.estimated_date})` : 'Check PIN Delivery'}
                  </button>
                </div>
              </div>

              <div className="lg:col-span-7 relative h-56 sm:h-72 lg:h-[340px] bg-[#E5E7EB]">
                <FashionImage
                  src={currentSlide.banner_image || '/src/assets/images/hero_nimo_editorial_1796476588953.jpg'}
                  alt={currentSlide.title}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            {bannerSlides.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => setSlideIdx((prev) => (prev - 1 + bannerSlides.length) % bannerSlides.length)}
                  aria-label="Previous promotional banner"
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-9 h-14 bg-white/90 text-[#212121] shadow-md rounded-sm flex items-center justify-center hover:bg-white cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSlideIdx((prev) => (prev + 1) % bannerSlides.length)}
                  aria-label="Next promotional banner"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-14 bg-white/90 text-[#212121] shadow-md rounded-sm flex items-center justify-center hover:bg-white cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-black/35 px-2.5 py-1 rounded-full">
                  {bannerSlides.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSlideIdx(idx)}
                      aria-label={`Slide ${idx + 1}`}
                      className={`h-2 rounded-full transition-all cursor-pointer ${
                        idx === slideIdx ? 'w-5 bg-white' : 'w-2 bg-white/55'
                      }`}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {/* 3. Fashion Deals, Trending & Best Sellers Shelf */}
      {!isFilteredView && (
        <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          <div className="bg-white border border-[#E4E7ED] rounded-lg p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F0F2F5] pb-3">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                {[
                  { id: 'deals', label: 'Fashion Deals', icon: BadgePercent },
                  { id: 'trending', label: 'Trending Now', icon: TrendingUp },
                  { id: 'bestsellers', label: 'Best Sellers', icon: Award },
                ].map((t) => {
                  const Icon = t.icon;
                  const active = shelfTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setShelfTab(t.id as typeof shelfTab)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active ? 'bg-[#2874F0] text-white' : 'bg-[#F1F3F6] text-[#4B5563] hover:text-[#212121]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {t.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={scrollToCatalog}
                className="text-xs font-semibold text-[#2874F0] hover:underline whitespace-nowrap cursor-pointer"
              >
                View All Products →
              </button>
            </div>

            <div className="flex gap-4 overflow-x-auto no-scrollbar pb-1">
              {activeShelfProducts.map((item) => (
                <div
                  key={item.id}
                  onClick={() => onSelectProduct(item)}
                  className="min-w-[175px] max-w-[190px] sm:min-w-[210px] border border-[#E4E7ED] rounded-md p-2.5 flex flex-col justify-between gap-2.5 hover:border-[#2874F0] transition-colors shrink-0 cursor-pointer bg-white"
                >
                  <div className="aspect-[4/3] bg-[#F1F3F6] rounded-sm overflow-hidden">
                    <FashionImage src={item.image_url} alt={item.name} className="w-full h-full object-cover" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-[11px] font-medium text-[#6B7280] truncate">{item.brand}</p>
                    <h3 className="text-xs sm:text-sm font-semibold text-[#212121] line-clamp-1">{item.name}</h3>
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-mono-num text-sm font-bold text-[#212121]">
                        {formatMoney(item.price)}
                      </span>
                      {item.discount_pct > 0 && (
                        <span className="text-[11px] font-semibold text-[#16A34A]">{item.discount_pct}% off</span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 4. Recently Viewed & Personalized Recommendations */}
      {!isFilteredView && (recentlyViewed.length > 0 || recommendedProducts.length > 0) && (
        <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-4">
          {recentlyViewed.length > 0 && (
            <div className="lg:col-span-5 bg-white border border-[#E4E7ED] rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-[#212121]">Recently Viewed</h2>
                <span className="text-xs text-[#6B7280]">{recentlyViewed.length} items</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {recentlyViewed.slice(0, 4).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectProduct(p)}
                    className="border border-[#E4E7ED] rounded-md p-2 text-left hover:border-[#2874F0] transition-colors cursor-pointer"
                  >
                    <div className="aspect-[4/3] bg-[#F1F3F6] rounded-sm overflow-hidden mb-1.5">
                      <FashionImage src={p.image_url} alt={p.name} className="w-full h-full object-cover" />
                    </div>
                    <p className="text-xs font-medium text-[#212121] line-clamp-1">{p.name}</p>
                    <p className="font-mono-num text-xs font-bold text-[#2874F0]">{formatMoney(p.price)}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div
            className={`${
              recentlyViewed.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'
            } bg-white border border-[#E4E7ED] rounded-lg p-4 space-y-3`}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#212121]">Recommended for Your Wardrobe</h2>
              {coupons[0] && (
                <span className="text-xs font-medium text-[#16A34A] font-mono-num">
                  Code {coupons[0].code}: {coupons[0].title}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {recommendedProducts.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectProduct(p)}
                  className="border border-[#E4E7ED] rounded-md p-2 text-left hover:border-[#2874F0] transition-colors cursor-pointer"
                >
                  <div className="aspect-[4/3] bg-[#F1F3F6] rounded-sm overflow-hidden mb-1.5">
                    <FashionImage src={p.image_url} alt={p.name} className="w-full h-full object-cover" />
                  </div>
                  <p className="text-[11px] text-[#6B7280] truncate">{p.brand}</p>
                  <p className="text-xs font-semibold text-[#212121] line-clamp-1">{p.name}</p>
                  <div className="flex items-baseline gap-1.5 mt-0.5">
                    <span className="font-mono-num text-xs font-bold text-[#212121]">{formatMoney(p.price)}</span>
                    {p.discount_pct > 0 && (
                      <span className="text-[10px] font-semibold text-[#16A34A]">{p.discount_pct}% off</span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 5. Main Product Catalog with Grid/List Toggle, Filters & Sort */}
      <section id="nimo-catalog" className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="bg-white border border-[#E4E7ED] rounded-lg p-4 sm:p-6 space-y-5">
          {/* Header + Filter Controls */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#F0F2F5] pb-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[#212121]">
                {selectedCategory === 'all'
                  ? 'All Fashion Essentials'
                  : categories.find((c) => c.slug === selectedCategory)?.name || 'Catalog'}
              </h2>
              <span className="text-xs text-[#6B7280] font-mono-num">
                ({filteredProducts.length} products)
              </span>
              {searchQuery.trim() && (
                <button
                  type="button"
                  onClick={onClearSearch}
                  className="text-xs font-medium text-[#2874F0] underline cursor-pointer ml-1"
                >
                  Clear &ldquo;{searchQuery}&rdquo;
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <div className="inline-flex items-center gap-1.5 bg-[#F1F3F6] px-2.5 py-1.5 rounded-md">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#4B5563]" />
                <select
                  value={selectedSize}
                  onChange={(e) => setSelectedSize(e.target.value)}
                  aria-label="Filter by size"
                  className="bg-transparent text-xs font-medium text-[#212121] focus:outline-none"
                >
                  <option value="all">Size: All</option>
                  {availableSizes.map((s) => (
                    <option key={s} value={s}>
                      Size {s}
                    </option>
                  ))}
                </select>
              </div>

              <select
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                aria-label="Filter by price"
                className="bg-[#F1F3F6] px-2.5 py-1.5 rounded-md text-xs font-medium text-[#212121] focus:outline-none"
              >
                <option value="all">Price: Any</option>
                <option value="1000">Under ₹1,000</option>
                <option value="2000">Under ₹2,000</option>
                <option value="3000">Under ₹3,000</option>
                <option value="5000">Under ₹5,000</option>
              </select>

              <label className="inline-flex items-center gap-1.5 bg-[#F1F3F6] px-2.5 py-1.5 rounded-md cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => setInStockOnly(e.target.checked)}
                  className="accent-[#2874F0]"
                />
                <span className="font-medium text-[#212121]">In Stock</span>
              </label>

              <div className="inline-flex items-center gap-1.5 bg-[#F1F3F6] px-2.5 py-1.5 rounded-md">
                <ArrowUpDown className="w-3.5 h-3.5 text-[#4B5563]" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                  aria-label="Sort products"
                  className="bg-transparent text-xs font-medium text-[#212121] focus:outline-none"
                >
                  <option value="featured">Relevance</option>
                  <option value="newest">Newest First</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                  <option value="rating">Customer Rating</option>
                </select>
              </div>

              <div className="inline-flex border border-[#E4E7ED] rounded-md overflow-hidden">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-label="Grid view"
                  className={`p-2 cursor-pointer ${
                    viewMode === 'grid' ? 'bg-[#2874F0] text-white' : 'bg-white text-[#4B5563]'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  aria-label="List view"
                  className={`p-2 cursor-pointer ${
                    viewMode === 'list' ? 'bg-[#2874F0] text-white' : 'bg-white text-[#4B5563]'
                  }`}
                >
                  <List className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Products Output */}
          {filteredProducts.length === 0 ? (
            <div className="py-14 text-center space-y-3">
              <p className="text-base font-semibold text-[#212121]">No matching products found.</p>
              <p className="text-sm text-[#6B7280]">Try adjusting your search or resetting filters.</p>
              <button
                type="button"
                onClick={() => {
                  onSelectCategory('all');
                  onClearSearch();
                  setSelectedSize('all');
                  setMaxPrice('all');
                  setInStockOnly(false);
                }}
                className="px-5 py-2.5 bg-[#2874F0] text-white text-xs font-semibold rounded-sm cursor-pointer"
              >
                Reset All Filters
              </button>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
              {filteredProducts.map((product) => {
                const wishlisted = wishlistIds.has(product.id);
                const outOfStock = product.stock <= 0;

                return (
                  <article
                    key={product.id}
                    className="group border border-[#E4E7ED] rounded-md bg-white flex flex-col justify-between overflow-hidden hover:shadow-md transition-shadow"
                  >
                    <div className="relative aspect-[4/3] bg-[#F8FAFC] overflow-hidden">
                      <button
                        type="button"
                        onClick={() => onSelectProduct(product)}
                        className="w-full h-full block cursor-pointer"
                      >
                        <FashionImage
                          src={product.image_url}
                          alt={product.name}
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                        />
                      </button>
                      <div className="absolute top-2 right-2 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleShareProduct(product)}
                          aria-label={`Share ${product.name}`}
                          className="w-8 h-8 rounded-full bg-white/95 border border-[#E4E7ED] flex items-center justify-center text-[#4B5563] hover:text-[#2874F0] shadow-xs cursor-pointer"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleWishlist(product.id)}
                          aria-label={wishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
                          className="w-8 h-8 rounded-full bg-white/95 border border-[#E4E7ED] flex items-center justify-center text-[#4B5563] hover:text-[#DC2626] shadow-xs cursor-pointer"
                        >
                          <Heart
                            className={`w-4 h-4 ${wishlisted ? 'fill-[#DC2626] text-[#DC2626]' : ''}`}
                          />
                        </button>
                      </div>
                    </div>

                    <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1 text-[11px] text-[#6B7280]">
                          <span className="font-medium truncate">{product.brand}</span>
                          {product.review_count > 0 && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-sm bg-[#16A34A] text-white font-mono-num text-[10px] font-semibold">
                              {product.avg_rating} <Star className="w-2.5 h-2.5 fill-white" />
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => onSelectProduct(product)}
                          className="text-left block w-full cursor-pointer"
                        >
                          <h3 className="text-xs sm:text-sm font-semibold text-[#212121] group-hover:text-[#2874F0] line-clamp-1">
                            {product.name}
                          </h3>
                        </button>

                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[11px] text-[#6B7280] line-clamp-1">
                            {product.category_name} · {outOfStock ? 'Out of Stock' : `${product.stock} left`}
                          </p>
                          <button
                            type="button"
                            onClick={() => onToggleProductLike(product.id)}
                            aria-label={product.liked_by_me ? 'Unlike product' : 'Like product'}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm border text-[11px] font-mono-num shrink-0 cursor-pointer ${
                              product.liked_by_me
                                ? 'bg-[#EFF5FF] border-[#2874F0] text-[#2874F0] font-semibold'
                                : 'bg-white border-[#E4E7ED] text-[#6B7280] hover:border-[#2874F0]'
                            }`}
                          >
                            <ThumbsUp className={`w-3 h-3 ${product.liked_by_me ? 'fill-[#2874F0]' : ''}`} />
                            {product.likes_count || 0}
                          </button>
                        </div>
                      </div>

                      <div className="space-y-2.5 pt-2 border-t border-[#F0F2F5]">
                        <div className="flex flex-wrap items-baseline gap-1.5">
                          <span className="font-mono-num text-sm sm:text-base font-bold text-[#212121]">
                            {formatMoney(product.price)}
                          </span>
                          {product.compare_at_price && product.compare_at_price > product.price && (
                            <span className="font-mono-num text-xs text-[#878787] line-through">
                              {formatMoney(product.compare_at_price)}
                            </span>
                          )}
                          {product.discount_pct > 0 && (
                            <span className="text-xs font-semibold text-[#16A34A]">
                              {product.discount_pct}% off
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={outOfStock}
                          onClick={() => onQuickAddToCart(product)}
                          className="w-full py-2 px-3 bg-[#2874F0] text-white text-xs font-semibold rounded-sm hover:bg-[#1D5FD1] disabled:bg-[#E5E7EB] disabled:text-[#9CA3AF] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                          {outOfStock ? 'Sold Out' : 'Add to Cart'}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            /* List View */
            <div className="divide-y divide-[#E4E7ED]">
              {filteredProducts.map((product) => {
                const wishlisted = wishlistIds.has(product.id);
                const outOfStock = product.stock <= 0;
                return (
                  <article
                    key={product.id}
                    className="py-4 flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center"
                  >
                    <div className="flex gap-4 flex-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelectProduct(product)}
                        className="w-28 sm:w-36 aspect-[4/3] bg-[#F1F3F6] rounded-md overflow-hidden shrink-0 cursor-pointer"
                      >
                        <FashionImage src={product.image_url} alt={product.name} className="w-full h-full object-cover" />
                      </button>

                      <div className="space-y-1 min-w-0">
                        <p className="text-xs font-medium text-[#6B7280]">
                          {product.brand} · {product.category_name}
                        </p>
                        <button
                          type="button"
                          onClick={() => onSelectProduct(product)}
                          className="text-left cursor-pointer"
                        >
                          <h3 className="text-sm sm:text-base font-semibold text-[#212121] hover:text-[#2874F0]">
                            {product.name}
                          </h3>
                        </button>
                        <p className="text-xs text-[#4B5563] line-clamp-2 max-w-xl">{product.description}</p>
                        <div className="flex flex-wrap items-center gap-3 text-xs pt-1">
                          {product.review_count > 0 && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-[#16A34A] text-white font-mono-num text-[11px] font-semibold">
                              {product.avg_rating} <Star className="w-3 h-3 fill-white" />
                            </span>
                          )}
                          <span className="text-[#6B7280]">Sizes: {product.sizes.join(', ')}</span>
                          <span className={outOfStock ? 'text-[#DC2626] font-medium' : 'text-[#16A34A] font-medium'}>
                            {outOfStock ? 'Out of stock' : `${product.stock} in stock`}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between w-full sm:w-auto gap-3 shrink-0">
                      <div className="sm:text-right">
                        <div className="flex items-baseline gap-2 sm:justify-end">
                          <span className="font-mono-num text-lg font-bold text-[#212121]">
                            {formatMoney(product.price)}
                          </span>
                          {product.compare_at_price && product.compare_at_price > product.price && (
                            <span className="font-mono-num text-xs text-[#878787] line-through">
                              {formatMoney(product.compare_at_price)}
                            </span>
                          )}
                        </div>
                        {product.discount_pct > 0 && (
                          <p className="text-xs font-semibold text-[#16A34A]">{product.discount_pct}% off</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onToggleProductLike(product.id)}
                          aria-label={product.liked_by_me ? 'Unlike product' : 'Like product'}
                          className={`h-9 px-2.5 border rounded-sm inline-flex items-center gap-1 text-xs font-mono-num cursor-pointer ${
                            product.liked_by_me
                              ? 'border-[#2874F0] bg-[#EFF5FF] text-[#2874F0] font-semibold'
                              : 'border-[#E4E7ED] text-[#4B5563] hover:border-[#2874F0]'
                          }`}
                        >
                          <ThumbsUp className={`w-3.5 h-3.5 ${product.liked_by_me ? 'fill-[#2874F0]' : ''}`} />
                          {product.likes_count || 0}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleShareProduct(product)}
                          aria-label={`Share ${product.name}`}
                          className="w-9 h-9 border border-[#E4E7ED] rounded-sm flex items-center justify-center hover:border-[#2874F0] text-[#4B5563] hover:text-[#2874F0] cursor-pointer"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleWishlist(product.id)}
                          aria-label="Toggle wishlist"
                          className="w-9 h-9 border border-[#E4E7ED] rounded-sm flex items-center justify-center hover:border-[#2874F0] cursor-pointer"
                        >
                          <Heart className={`w-4 h-4 ${wishlisted ? 'fill-[#DC2626] text-[#DC2626]' : 'text-[#4B5563]'}`} />
                        </button>
                        <button
                          type="button"
                          disabled={outOfStock}
                          onClick={() => onQuickAddToCart(product)}
                          className="px-4 py-2 bg-[#2874F0] text-white text-xs font-semibold rounded-sm hover:bg-[#1D5FD1] disabled:bg-[#E5E7EB] cursor-pointer disabled:cursor-not-allowed"
                        >
                          Add to Cart
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
