import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Heart,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Share2,
  ShoppingCart,
  Upload,
  Video,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { apiFetch, formatMoney, uploadWithProgress } from '../api';
import type { Product, ReelItem } from '../types';
import { FashionImage } from './BrandMark';

interface ReelsViewProps {
  reels: ReelItem[];
  products: Product[];
  customerToken: string | null;
  allowCustomerReels?: boolean;
  onUpdateReels: (reels: ReelItem[]) => void;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onBuyNow: (product: Product) => void;
  onRequireLogin: () => void;
  onNotify: (msg: string) => void;
}

function isVideoUrl(reel: ReelItem): boolean {
  if (reel.media_type === 'video') return true;
  return /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(reel.media_url);
}

const MAX_REEL_BYTES = 35 * 1024 * 1024;
const ALLOWED_REEL_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export function ReelsView({
  reels,
  products,
  customerToken,
  allowCustomerReels = true,
  onUpdateReels,
  onSelectProduct,
  onAddToCart,
  onBuyNow,
  onRequireLogin,
  onNotify,
}: ReelsViewProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const touchStartY = useRef<number | null>(null);

  // Customer video upload modal + submission tracker
  const [uploadOpen, setUploadOpen] = useState(false);
  const [myReels, setMyReels] = useState<ReelItem[]>([]);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [linkedProductId, setLinkedProductId] = useState('');
  const [uploadPct, setUploadPct] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const currentReel = reels[activeIndex] || null;

  const loadMyReels = async (token: string) => {
    try {
      const res = await apiFetch<{ reels: ReelItem[] }>('/api/reels/my', { token });
      setMyReels(res.reels || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (customerToken) {
      loadMyReels(customerToken);
    } else {
      setMyReels([]);
    }
  }, [customerToken]);

  const goNext = () => {
    if (reels.length === 0) return;
    setActiveIndex((idx) => (idx + 1) % reels.length);
    setPlaying(true);
  };

  const goPrev = () => {
    if (reels.length === 0) return;
    setActiveIndex((idx) => (idx - 1 + reels.length) % reels.length);
    setPlaying(true);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (uploadOpen) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'Escape' && fullscreen) {
        setFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reels.length, fullscreen, uploadOpen]);

  const handleLike = async (reel: ReelItem) => {
    if (!customerToken) {
      onRequireLogin();
      return;
    }
    try {
      const res = await apiFetch<{ liked: boolean; likes_count: number }>(`/api/reels/${reel.id}/like`, {
        method: 'POST',
        token: customerToken,
      });
      onUpdateReels(
        reels.map((r) => (r.id === reel.id ? { ...r, liked_by_me: res.liked, likes_count: res.likes_count } : r))
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update like.');
    }
  };

  const handleShare = async (reel: ReelItem) => {
    const url = reel.product_slug
      ? `${window.location.origin}/?product=${encodeURIComponent(reel.product_slug)}`
      : window.location.origin;
    try {
      const res = await apiFetch<{ shares_count: number }>(`/api/reels/${reel.id}/share`, { method: 'POST' });
      onUpdateReels(reels.map((r) => (r.id === reel.id ? { ...r, shares_count: res.shares_count } : r)));
      if (navigator.share) {
        await navigator.share({ title: `${reel.title} — NIMO FASHION`, url });
      } else {
        await navigator.clipboard.writeText(url);
        onNotify('Reel product link copied to clipboard.');
      }
    } catch {
      onNotify(`Share link: ${url}`);
    }
  };

  const resolveLinkedProduct = (reel: ReelItem): Product | null => {
    if (!reel.product_id) return null;
    return products.find((p) => p.id === reel.product_id) || null;
  };

  const openUploadModal = () => {
    if (!customerToken) {
      onRequireLogin();
      return;
    }
    setUploadError('');
    setUploadPct(0);
    setUploadOpen(true);
  };

  const handleFileChange = (file: File | null) => {
    setUploadError('');
    if (!file) {
      setVideoFile(null);
      return;
    }
    if (!ALLOWED_REEL_MIMES.has(file.type)) {
      setUploadError('Only MP4, WEBM, MOV videos or JPG, PNG, WEBP lookbook images are allowed.');
      setVideoFile(null);
      return;
    }
    if (file.size > MAX_REEL_BYTES) {
      setUploadError('File exceeds 35 MB size limit. Please choose a shorter clip.');
      setVideoFile(null);
      return;
    }
    setVideoFile(file);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerToken) {
      onRequireLogin();
      return;
    }
    if (!videoFile) {
      setUploadError('Please select a valid video or lookbook file.');
      return;
    }
    if (title.trim().length < 3 || caption.trim().length < 3) {
      setUploadError('Title and caption must be at least 3 characters.');
      return;
    }

    setUploading(true);
    setUploadError('');
    setUploadPct(5);
    try {
      const fd = new FormData();
      fd.append('video', videoFile);
      fd.append('title', title.trim());
      fd.append('caption', caption.trim());
      if (linkedProductId) fd.append('product_id', linkedProductId);

      const res = await uploadWithProgress<{ reel: ReelItem; message: string }>(
        '/api/reels/upload',
        fd,
        customerToken,
        (pct) => setUploadPct(pct)
      );

      setTitle('');
      setCaption('');
      setLinkedProductId('');
      setVideoFile(null);
      setUploadPct(100);
      setUploadOpen(false);
      onNotify(res.message || 'Reel submitted for review!');
      await loadMyReels(customerToken);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to upload reel.');
    } finally {
      setUploading(false);
    }
  };

  const linkedProduct = currentReel ? resolveLinkedProduct(currentReel) : null;

  return (
    <section
      className={
        fullscreen
          ? 'fixed inset-0 z-50 bg-[#0B1120] flex flex-col items-center justify-center p-0 sm:p-4'
          : 'max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6'
      }
    >
      {reels.length === 0 || !currentReel ? (
        <div className="bg-white border border-[#E4E7ED] rounded-lg p-12 text-center space-y-4">
          <p className="text-sm text-[#6B7280]">No lookbook reels published yet.</p>
          {allowCustomerReels && (
            <button
              type="button"
              onClick={openUploadModal}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#111111] text-[#FACC15] text-xs font-bold rounded-sm cursor-pointer"
            >
              <Upload className="w-4 h-4" /> Upload First Style Video
            </button>
          )}
        </div>
      ) : (
        <div
          className={`grid grid-cols-1 lg:grid-cols-12 gap-6 items-start w-full ${
            fullscreen ? 'max-w-lg h-full' : ''
          }`}
        >
          {/* Vertical Swipeable Reel Player */}
          <div
            onTouchStart={(e) => {
              touchStartY.current = e.touches[0]?.clientY ?? null;
            }}
            onTouchEnd={(e) => {
              if (touchStartY.current === null) return;
              const endY = e.changedTouches[0]?.clientY ?? touchStartY.current;
              const diff = touchStartY.current - endY;
              touchStartY.current = null;
              if (diff > 45) goNext();
              else if (diff < -45) goPrev();
            }}
            className={`${
              fullscreen ? 'col-span-full h-full' : 'lg:col-span-5 lg:col-start-2'
            } relative mx-auto w-full max-w-[420px] ${
              fullscreen ? 'h-[100dvh] sm:h-[88vh]' : 'h-[72vh] min-h-[520px] max-h-[680px]'
            } bg-[#0F172A] text-white sm:rounded-xl overflow-hidden shadow-xl select-none`}
          >
            {/* Media Frame */}
            {isVideoUrl(currentReel) ? (
              <video
                key={currentReel.id}
                src={currentReel.media_url}
                autoPlay={playing}
                loop
                muted
                playsInline
                controls={false}
                className="w-full h-full object-cover"
              />
            ) : (
              <FashionImage
                src={currentReel.media_url}
                alt={currentReel.title}
                className={`w-full h-full object-cover transition-transform duration-700 ${
                  playing ? 'animate-ken-burns' : ''
                }`}
              />
            )}

            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-black/40 pointer-events-none" />

            {/* Top Controls */}
            <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  aria-label={playing ? 'Pause reel' : 'Play reel'}
                  className="w-10 h-10 rounded-full bg-black/50 border border-white/25 flex items-center justify-center hover:bg-white hover:text-[#111827] transition-colors cursor-pointer"
                >
                  {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                </button>
                <span className="text-xs font-mono-num bg-black/50 px-2.5 py-1 rounded-full">
                  {activeIndex + 1} / {reels.length}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {!fullscreen && allowCustomerReels && (
                  <button
                    type="button"
                    onClick={openUploadModal}
                    className="lg:hidden inline-flex items-center gap-1 px-3 py-2 rounded-full bg-[#FACC15] text-[#111111] text-[11px] font-bold shadow-md cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" /> Post Reel
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFullscreen((f) => !f)}
                  aria-label={fullscreen ? 'Exit full screen' : 'Open full screen'}
                  className="w-10 h-10 rounded-full bg-black/50 border border-white/25 flex items-center justify-center hover:bg-white hover:text-[#111827] transition-colors cursor-pointer"
                >
                  {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Right Action Rail (Swipe Nav + Like + Share) */}
            <div className="absolute right-3 bottom-36 flex flex-col items-center gap-3">
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous reel"
                className="w-10 h-10 rounded-full bg-black/50 border border-white/25 flex items-center justify-center hover:bg-[#2874F0] cursor-pointer"
              >
                <ChevronUp className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={goNext}
                aria-label="Next reel"
                className="w-10 h-10 rounded-full bg-black/50 border border-white/25 flex items-center justify-center hover:bg-[#2874F0] cursor-pointer"
              >
                <ChevronDown className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => handleLike(currentReel)}
                className="flex flex-col items-center gap-0.5 cursor-pointer"
                aria-label="Like reel"
              >
                <span
                  className={`w-10 h-10 rounded-full flex items-center justify-center border ${
                    currentReel.liked_by_me
                      ? 'bg-[#DC2626] border-[#DC2626] text-white'
                      : 'bg-black/50 border-white/25 text-white'
                  }`}
                >
                  <Heart className="w-4 h-4" fill={currentReel.liked_by_me ? 'currentColor' : 'none'} />
                </span>
                <span className="font-mono-num text-[11px]">{currentReel.likes_count}</span>
              </button>

              <button
                type="button"
                onClick={() => handleShare(currentReel)}
                className="flex flex-col items-center gap-0.5 cursor-pointer"
                aria-label="Share reel"
              >
                <span className="w-10 h-10 rounded-full bg-black/50 border border-white/25 flex items-center justify-center">
                  <Share2 className="w-4 h-4" />
                </span>
                <span className="font-mono-num text-[11px]">{currentReel.shares_count}</span>
              </button>
            </div>

            {/* Bottom Caption + Direct Shop Overlay (Open Product, Add to Cart, Buy Now) */}
            <div className="absolute bottom-0 inset-x-0 p-4 space-y-3">
              <div className="pr-14 space-y-1">
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-lg font-bold text-white leading-snug">{currentReel.title}</h2>
                  {currentReel.uploader_name && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-xs bg-white/20 text-white">
                      @{currentReel.uploader_name}
                    </span>
                  )}
                </div>
                <p className="text-xs text-white/85 line-clamp-2">{currentReel.caption}</p>
              </div>

              {linkedProduct && (
                <div className="bg-white text-[#212121] rounded-md p-2.5 flex items-center justify-between gap-2 shadow-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setFullscreen(false);
                      onSelectProduct(linkedProduct);
                    }}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="w-11 h-11 bg-[#F1F3F6] rounded-sm overflow-hidden shrink-0">
                      <FashionImage
                        src={linkedProduct.image_url}
                        alt={linkedProduct.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">{linkedProduct.name}</p>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-num text-xs font-bold text-[#2874F0]">
                          {formatMoney(linkedProduct.price)}
                        </span>
                        <span className="text-[10px] text-[#6B7280] inline-flex items-center gap-0.5">
                          Open <ExternalLink className="w-2.5 h-2.5" />
                        </span>
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={linkedProduct.stock <= 0}
                      onClick={() => onAddToCart(linkedProduct)}
                      className="px-2.5 py-2 bg-[#FF9F00] text-[#111827] text-xs font-bold rounded-sm hover:bg-[#F59E0B] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <ShoppingCart className="w-3.5 h-3.5" />
                      Add
                    </button>
                    <button
                      type="button"
                      disabled={linkedProduct.stock <= 0}
                      onClick={() => {
                        setFullscreen(false);
                        onBuyNow(linkedProduct);
                      }}
                      className="px-2.5 py-2 bg-[#FB641B] text-white text-xs font-bold rounded-sm hover:bg-[#EA580C] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      Buy Now
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Desktop Queue Selector + Upload CTA + My Submissions */}
          {!fullscreen && (
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#F0F2F5] pb-3">
                  <div className="space-y-1">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#2874F0]">
                      Video Shopping Feed
                    </p>
                    <h1 className="font-display text-2xl font-bold text-[#212121]">NIMO Lookbook Reels</h1>
                    <p className="text-xs text-[#6B7280]">
                      Swipe up/down or pick a reel to shop products directly with Buy Now.
                    </p>
                  </div>

                  {allowCustomerReels && (
                    <button
                      type="button"
                      onClick={openUploadModal}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#111111] text-[#FACC15] text-xs font-bold rounded-sm hover:bg-[#1F2937] cursor-pointer shrink-0"
                    >
                      <Upload className="w-3.5 h-3.5" /> Upload Video
                    </button>
                  )}
                </div>

                <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                  {reels.map((r, idx) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setActiveIndex(idx);
                        setPlaying(true);
                      }}
                      className={`w-full flex items-center gap-3 p-2.5 border rounded-md text-left transition-colors cursor-pointer ${
                        idx === activeIndex
                          ? 'border-[#2874F0] bg-[#EFF5FF]'
                          : 'border-[#E4E7ED] hover:border-[#2874F0]'
                      }`}
                    >
                      <div className="w-14 h-16 bg-[#F1F3F6] rounded-sm overflow-hidden shrink-0 flex items-center justify-center">
                        {isVideoUrl(r) ? (
                          <Video className="w-5 h-5 text-[#2874F0]" />
                        ) : (
                          <FashionImage src={r.media_url} alt={r.title} className="w-full h-full object-cover" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-[#212121] truncate">{r.title}</p>
                        <p className="text-[11px] text-[#6B7280] line-clamp-1">{r.caption}</p>
                        <p className="text-[11px] text-[#2874F0] font-medium mt-1">
                          {r.likes_count} likes · {r.product_name || 'Editorial Look'}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {myReels.length > 0 && (
                <div className="bg-white border border-[#E4E7ED] rounded-lg p-4 space-y-2.5 text-xs">
                  <h2 className="font-bold text-[#212121]">My Uploaded Reels ({myReels.length})</h2>
                  <div className="divide-y divide-[#F0F2F5] max-h-48 overflow-y-auto">
                    {myReels.map((mr) => (
                      <div key={mr.id} className="py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-[#212121] truncate">{mr.title}</p>
                          {mr.rejection_reason && (
                            <p className="text-[11px] text-[#DC2626]">{mr.rejection_reason}</p>
                          )}
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-xs font-bold uppercase text-[10px] shrink-0 ${
                            mr.status === 'approved'
                              ? 'bg-[#DCFCE7] text-[#166534]'
                              : mr.status === 'rejected'
                              ? 'bg-[#FEE2E2] text-[#991B1B]'
                              : 'bg-[#FEF9C3] text-[#854D0E]'
                          }`}
                        >
                          {mr.status || 'pending'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Upload Video Modal */}
      {uploadOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Upload Style Reel"
        >
          <form
            onSubmit={handleUploadSubmit}
            className="bg-white border border-[#E4E7ED] rounded-xl w-full max-w-md overflow-hidden shadow-2xl text-xs"
          >
            <div className="bg-[#111111] text-white px-5 py-4 flex items-center justify-between border-b-2 border-[#FACC15]">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#FACC15]">NIMO Reels Creator</p>
                <h3 className="font-display text-lg font-bold">Upload Short Product Video</h3>
              </div>
              <button
                type="button"
                onClick={() => !uploading && setUploadOpen(false)}
                className="w-8 h-8 rounded-sm bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5">
              {uploadError && (
                <div className="p-2.5 bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] rounded-sm">
                  {uploadError}
                </div>
              )}

              <div className="space-y-1">
                <label className="font-semibold text-[#212121]">
                  Video or Lookbook File * (MP4, WEBM, MOV, JPG, PNG, WEBP · max 35 MB)
                </label>
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,image/jpeg,image/png,image/webp"
                  onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                  className="w-full px-3 py-2 border border-dashed border-[#D1D5DB] rounded-sm bg-[#F8FAFC]"
                />
                {videoFile && (
                  <p className="text-[11px] text-[#16A34A] font-medium">
                    Selected: {videoFile.name} ({(videoFile.size / (1024 * 1024)).toFixed(2)} MB)
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-[#212121]">Reel Title *</label>
                <input
                  required
                  minLength={3}
                  placeholder="e.g. Linen Shirt Summer Styling"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-[#212121]">Caption *</label>
                <textarea
                  required
                  minLength={3}
                  rows={2}
                  placeholder="Share fit details, styling tips, or fabric review..."
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-[#212121]">Link a NIMO Product</label>
                <select
                  value={linkedProductId}
                  onChange={(e) => setLinkedProductId(e.target.value)}
                  className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm bg-white"
                >
                  <option value="">No product tag (Editorial Look)</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatMoney(p.price)})
                    </option>
                  ))}
                </select>
              </div>

              {uploading && (
                <div className="space-y-1">
                  <div className="flex justify-between font-mono-num text-[11px] text-[#2874F0] font-semibold">
                    <span>Uploading video...</span>
                    <span>{uploadPct}%</span>
                  </div>
                  <div className="w-full h-2 bg-[#E5E7EB] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#2874F0] transition-all duration-150"
                      style={{ width: `${uploadPct}%` }}
                    />
                  </div>
                </div>
              )}

              <p className="text-[11px] text-[#6B7280]">
                Uploaded videos enter the Admin moderation queue and appear in the live Reels feed once approved.
              </p>

              <button
                type="submit"
                disabled={uploading}
                className="w-full py-3 bg-[#111111] text-[#FACC15] font-bold rounded-sm hover:bg-[#1F2937] disabled:opacity-50 cursor-pointer"
              >
                {uploading ? `Uploading (${uploadPct}%)...` : 'Submit Reel for Approval'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
