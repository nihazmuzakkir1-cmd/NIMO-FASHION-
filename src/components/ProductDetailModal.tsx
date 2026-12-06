import {
  Check,
  Heart,
  MapPin,
  Share2,
  ShoppingCart,
  Star,
  ThumbsUp,
  Truck,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch, formatMoney, formatShortDate } from '../api';
import type { PincodeInfo, Product, Review } from '../types';
import { FashionImage } from './BrandMark';

interface ProductDetailModalProps {
  product: Product;
  isWishlisted: boolean;
  customerToken: string | null;
  defaultPincode: string;
  onClose: () => void;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product, size: string, color: string, quantity: number) => void;
  onBuyNow: (product: Product, size: string, color: string, quantity: number) => void;
  onToggleWishlist: (productId: number) => void;
  onToggleProductLike: (productId: number) => void;
  onRequireLogin: () => void;
  onNotify: (msg: string) => void;
  onPincodeChecked?: (info: PincodeInfo) => void;
}

export function ProductDetailModal({
  product,
  isWishlisted,
  customerToken,
  defaultPincode,
  onClose,
  onSelectProduct,
  onAddToCart,
  onBuyNow,
  onToggleWishlist,
  onToggleProductLike,
  onRequireLogin,
  onNotify,
  onPincodeChecked,
}: ProductDetailModalProps) {
  const [selectedSize, setSelectedSize] = useState(product.sizes[0] || 'M');
  const [selectedColor, setSelectedColor] = useState(product.colors[0]?.name || 'Default');
  const [quantity, setQuantity] = useState(1);
  const [activeImage, setActiveImage] = useState(product.image_url);
  const [zoomed, setZoomed] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState({ x: 50, y: 50 });
  const [reviews, setReviews] = useState<Review[]>([]);
  const [similar, setSimilar] = useState<Product[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(true);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  const [pincode, setPincode] = useState(defaultPincode || '560001');
  const [pinStatus, setPinStatus] = useState<PincodeInfo | null>(null);
  const [pinError, setPinError] = useState('');
  const [checkingPin, setCheckingPin] = useState(false);

  const gallery = product.gallery.length > 0 ? product.gallery : [product.image_url];

  const checkPincode = async (code: string) => {
    setCheckingPin(true);
    setPinError('');
    try {
      const info = await apiFetch<PincodeInfo>(`/api/pincode/${encodeURIComponent(code)}`);
      setPinStatus(info);
      onPincodeChecked?.(info);
    } catch (err) {
      setPinStatus(null);
      setPinError(err instanceof Error ? err.message : 'Invalid PIN code.');
    } finally {
      setCheckingPin(false);
    }
  };

  useEffect(() => {
    setSelectedSize(product.sizes[0] || 'M');
    setSelectedColor(product.colors[0]?.name || 'Default');
    setQuantity(1);
    setActiveImage(product.image_url);
    setZoomed(false);
    setLoadingReviews(true);
    apiFetch<{ product: Product; reviews: Review[]; similar: Product[] }>(`/api/products/${product.id}`, {
      token: customerToken,
    })
      .then((res) => {
        setReviews(res.reviews);
        setSimilar(res.similar || []);
      })
      .catch(() => {
        setReviews([]);
        setSimilar([]);
      })
      .finally(() => setLoadingReviews(false));

    if (pincode) {
      checkPincode(pincode);
    }
  }, [product.id, customerToken]);

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/?product=${encodeURIComponent(product.slug)}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${product.name} — NIMO FASHION`,
          text: `Check out ${product.name} at NIMO FASHION`,
          url: shareUrl,
        });
      } else {
        await navigator.clipboard.writeText(shareUrl);
      }
      setCopiedShare(true);
      onNotify('Unique product link copied to clipboard.');
      setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      onNotify(`Share link: ${shareUrl}`);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerToken) {
      onRequireLogin();
      return;
    }
    if (comment.trim().length < 3) {
      onNotify('Please write a short review before submitting.');
      return;
    }
    setSubmittingReview(true);
    try {
      const res = await apiFetch<{ reviews: Review[] }>(`/api/products/${product.id}/reviews`, {
        method: 'POST',
        token: customerToken,
        body: JSON.stringify({ rating, comment: comment.trim() }),
      });
      setReviews(res.reviews);
      setComment('');
      setRating(5);
      onNotify('Thank you! Your review is now live.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to submit review.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const outOfStock = product.stock <= 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-0 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={product.name}
    >
      <div className="bg-white w-full max-w-5xl max-h-[100dvh] sm:max-h-[92vh] overflow-y-auto sm:rounded-lg border border-[#E4E7ED] shadow-2xl">
        <div className="sticky top-0 z-10 bg-white border-b border-[#E4E7ED] px-4 sm:px-6 py-3 flex items-center justify-between">
          <p className="text-xs font-semibold text-[#6B7280]">
            {product.brand} · {product.category_name}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#E4E7ED] rounded-sm text-[#212121] hover:border-[#2874F0] cursor-pointer"
            >
              {copiedShare ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Share2 className="w-3.5 h-3.5 text-[#2874F0]" />}
              {copiedShare ? 'Link Copied' : 'Share'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close product details"
              className="w-9 h-9 flex items-center justify-center border border-[#E4E7ED] rounded-sm hover:bg-[#F1F3F6] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 p-4 sm:p-7">
          {/* Left Gallery with Zoom */}
          <div className="lg:col-span-5 space-y-3">
            <div
              onMouseMove={(e) => {
                if (!zoomed) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const x = ((e.clientX - rect.left) / rect.width) * 100;
                const y = ((e.clientY - rect.top) / rect.height) * 100;
                setZoomOrigin({ x, y });
              }}
              onClick={() => setZoomed((z) => !z)}
              className="relative aspect-[4/3] bg-[#F1F3F6] border border-[#E4E7ED] rounded-md overflow-hidden cursor-zoom-in"
            >
              <div
                className="w-full h-full transition-transform duration-200"
                style={{
                  transform: zoomed ? 'scale(1.85)' : 'scale(1)',
                  transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`,
                }}
              >
                <FashionImage src={activeImage} alt={product.name} className="w-full h-full object-cover" />
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setZoomed((z) => !z);
                }}
                aria-label={zoomed ? 'Zoom out image' : 'Zoom in image'}
                className="absolute bottom-3 right-3 px-2.5 py-1.5 bg-white/95 border border-[#E4E7ED] rounded-sm text-xs font-medium text-[#212121] inline-flex items-center gap-1 shadow-xs cursor-pointer"
              >
                {zoomed ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
                {zoomed ? 'Reset' : 'Zoom'}
              </button>
            </div>

            {gallery.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto">
                {gallery.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setActiveImage(img);
                      setZoomed(false);
                    }}
                    className={`w-18 h-14 border rounded-sm overflow-hidden shrink-0 cursor-pointer ${
                      activeImage === img ? 'border-[#2874F0] ring-2 ring-[#2874F0]/25' : 'border-[#E4E7ED]'
                    }`}
                  >
                    <FashionImage src={img} alt={`${product.name} view ${idx + 1}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}

            {/* Primary CTA Buttons on Desktop under gallery */}
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                disabled={outOfStock}
                onClick={() => onAddToCart(product, selectedSize, selectedColor, quantity)}
                className="h-12 bg-[#FF9F00] text-[#111827] text-sm font-bold rounded-sm hover:bg-[#F59E0B] disabled:bg-[#E5E7EB] disabled:text-[#9CA3AF] inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
              >
                <ShoppingCart className="w-4 h-4" />
                ADD TO CART
              </button>
              <button
                type="button"
                disabled={outOfStock}
                onClick={() => onBuyNow(product, selectedSize, selectedColor, quantity)}
                className="h-12 bg-[#FB641B] text-white text-sm font-bold rounded-sm hover:bg-[#EA580C] disabled:bg-[#E5E7EB] disabled:text-[#9CA3AF] inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
              >
                <Zap className="w-4 h-4" />
                BUY NOW
              </button>
            </div>
          </div>

          {/* Right Product Details & PIN Check */}
          <div className="lg:col-span-7 space-y-5">
            <div className="space-y-1.5 border-b border-[#F0F2F5] pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#2874F0]">
                  {product.brand}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onToggleProductLike(product.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm border text-xs font-medium cursor-pointer ${
                      product.liked_by_me
                        ? 'bg-[#EFF5FF] border-[#2874F0] text-[#2874F0] font-semibold'
                        : 'border-[#E4E7ED] text-[#4B5563] hover:border-[#2874F0]'
                    }`}
                  >
                    <ThumbsUp className={`w-3.5 h-3.5 ${product.liked_by_me ? 'fill-[#2874F0]' : ''}`} />
                    Like ({product.likes_count || 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleWishlist(product.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4B5563] hover:text-[#DC2626] cursor-pointer"
                  >
                    <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-[#DC2626] text-[#DC2626]' : ''}`} />
                    {isWishlisted ? 'Saved' : 'Save to Wishlist'}
                  </button>
                </div>
              </div>

              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#212121]">{product.name}</h2>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-[#16A34A] text-white font-mono-num text-xs font-bold">
                  {product.avg_rating > 0 ? product.avg_rating : '4.5'} <Star className="w-3 h-3 fill-white" />
                </span>
                <span className="text-xs text-[#6B7280] font-medium">
                  {reviews.length} Ratings & Reviews
                </span>
                <span className={`text-xs font-semibold ${outOfStock ? 'text-[#DC2626]' : 'text-[#16A34A]'}`}>
                  {outOfStock ? 'Out of Stock' : `In Stock (${product.stock} available)`}
                </span>
              </div>

              <div className="flex items-baseline gap-3 pt-2">
                <span className="font-mono-num text-2xl sm:text-3xl font-bold text-[#212121]">
                  {formatMoney(product.price)}
                </span>
                {product.compare_at_price && product.compare_at_price > product.price && (
                  <span className="font-mono-num text-sm text-[#878787] line-through">
                    {formatMoney(product.compare_at_price)}
                  </span>
                )}
                {product.discount_pct > 0 && (
                  <span className="text-sm font-bold text-[#16A34A]">{product.discount_pct}% off</span>
                )}
              </div>
            </div>

            <p className="text-sm text-[#4B5563] leading-relaxed">{product.description}</p>

            {/* Color & Size */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {product.colors.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#212121]">
                    Color: <span className="text-[#6B7280] font-normal">{selectedColor}</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {product.colors.map((c) => (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => setSelectedColor(c.name)}
                        className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs rounded-sm border cursor-pointer ${
                          selectedColor === c.name
                            ? 'border-[#2874F0] bg-[#EFF5FF] font-semibold text-[#2874F0]'
                            : 'border-[#E4E7ED] bg-white text-[#4B5563]'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-black/15"
                          style={{ backgroundColor: c.hex }}
                        />
                        {c.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#212121]">Size</p>
                <div className="flex flex-wrap gap-2">
                  {product.sizes.map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setSelectedSize(size)}
                      className={`min-w-[44px] h-9 px-2.5 text-xs font-semibold rounded-sm border cursor-pointer ${
                        selectedSize === size
                          ? 'bg-[#2874F0] text-white border-[#2874F0]'
                          : 'bg-white text-[#212121] border-[#E4E7ED] hover:border-[#2874F0]'
                      }`}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Quantity */}
            <div className="flex items-center gap-3 text-xs">
              <span className="font-semibold text-[#212121]">Quantity:</span>
              <div className="inline-flex items-center border border-[#E4E7ED] rounded-sm">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="w-8 h-8 hover:bg-[#F1F3F6] font-bold cursor-pointer"
                >
                  −
                </button>
                <span className="w-9 text-center font-mono-num font-semibold">{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(Math.max(1, product.stock), q + 1))}
                  className="w-8 h-8 hover:bg-[#F1F3F6] font-bold cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            {/* PIN Code Delivery Availability Checker */}
            <div className="bg-[#F8FAFC] border border-[#E4E7ED] rounded-md p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#212121]">
                <MapPin className="w-4 h-4 text-[#2874F0]" />
                Delivery Availability & Estimated Date
              </div>
              <div className="flex gap-2 max-w-sm">
                <input
                  type="text"
                  maxLength={6}
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))}
                  placeholder="Enter 5 or 6 digit PIN"
                  className="flex-1 px-3 py-1.5 text-xs font-mono-num bg-white border border-[#D1D5DB] rounded-sm focus:outline-none focus:border-[#2874F0]"
                />
                <button
                  type="button"
                  disabled={checkingPin}
                  onClick={() => checkPincode(pincode)}
                  className="px-4 py-1.5 bg-[#2874F0] text-white text-xs font-semibold rounded-sm hover:bg-[#1D5FD1] cursor-pointer"
                >
                  {checkingPin ? 'Checking...' : 'Check'}
                </button>
              </div>
              {pinError && <p className="text-xs text-[#DC2626]">{pinError}</p>}
              {pinStatus && (
                <div className="text-xs space-y-1 text-[#374151]">
                  <p className="font-semibold text-[#16A34A] inline-flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5" />
                    Delivery by {pinStatus.estimated_date} ({pinStatus.city_zone})
                  </p>
                  <p className="text-[#6B7280]">
                    Cash on Delivery Available · 7-Day Easy Returns · {pinStatus.free_delivery_note}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Similar Products */}
        {similar.length > 0 && (
          <div className="border-t border-[#E4E7ED] p-4 sm:p-7 bg-[#F8FAFC] space-y-3">
            <h3 className="font-display text-lg font-bold text-[#212121]">Similar Products & Recommendations</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {similar.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectProduct(item)}
                  className="bg-white border border-[#E4E7ED] rounded-md p-2.5 text-left hover:border-[#2874F0] transition-colors cursor-pointer"
                >
                  <div className="aspect-[4/3] bg-[#F1F3F6] rounded-sm overflow-hidden mb-2">
                    <FashionImage src={item.image_url} alt={item.name} className="w-full h-full object-cover" />
                  </div>
                  <p className="text-xs font-semibold text-[#212121] line-clamp-1">{item.name}</p>
                  <p className="font-mono-num text-xs font-bold text-[#2874F0] mt-0.5">{formatMoney(item.price)}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Product Reviews */}
        <div className="border-t border-[#E4E7ED] p-4 sm:p-7 bg-white space-y-5">
          <h3 className="font-display text-lg font-bold text-[#212121]">
            Customer Ratings & Reviews ({reviews.length})
          </h3>

          <form onSubmit={handleSubmitReview} className="bg-[#F8FAFC] border border-[#E4E7ED] rounded-md p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#212121]">Rate this product</p>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button key={star} type="button" onClick={() => setRating(star)} className="p-1 cursor-pointer">
                    <Star
                      className={`w-4 h-4 ${star <= rating ? 'fill-[#FF9F00] text-[#FF9F00]' : 'text-[#D1D5DB]'}`}
                    />
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={customerToken ? 'Share fabric, fit, and delivery feedback...' : 'Sign in to post a review'}
                className="flex-1 px-3 py-2 text-xs bg-white border border-[#D1D5DB] rounded-sm focus:outline-none focus:border-[#2874F0]"
              />
              <button
                type="submit"
                disabled={submittingReview}
                className="px-5 py-2 bg-[#2874F0] text-white text-xs font-semibold rounded-sm hover:bg-[#1D5FD1] cursor-pointer"
              >
                {customerToken ? (submittingReview ? 'Submitting...' : 'Submit Review') : 'Sign In'}
              </button>
            </div>
          </form>

          {loadingReviews ? (
            <p className="text-xs text-[#6B7280]">Loading reviews...</p>
          ) : reviews.length === 0 ? (
            <p className="text-xs text-[#6B7280]">No customer reviews yet. Be the first to review!</p>
          ) : (
            <div className="divide-y divide-[#F0F2F5]">
              {reviews.map((rev) => (
                <div key={rev.id} className="py-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded-sm bg-[#16A34A] text-white font-mono-num text-[10px] font-bold">
                        {rev.rating} ★
                      </span>
                      <span className="text-xs font-semibold text-[#212121]">{rev.customer_name}</span>
                    </div>
                    <span className="text-[11px] text-[#6B7280]">{formatShortDate(rev.created_at)}</span>
                  </div>
                  <p className="text-xs sm:text-sm text-[#4B5563]">{rev.comment}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
