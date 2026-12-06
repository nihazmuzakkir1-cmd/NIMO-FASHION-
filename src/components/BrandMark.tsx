import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Shirt } from 'lucide-react';

const BrandLogoContext = createContext<string>('');

export function BrandLogoProvider({
  logoUrl,
  children,
}: {
  logoUrl?: string | null;
  children: ReactNode;
}) {
  return (
    <BrandLogoContext.Provider value={(logoUrl || '').trim()}>
      {children}
    </BrandLogoContext.Provider>
  );
}

export function useBrandLogo() {
  return useContext(BrandLogoContext);
}

/**
 * Compact square NIMO FASHION emblem in stylish black, white & yellow,
 * or Admin-configured custom app logo URL with seamless fallback.
 */
export function NimoLogo({
  className = 'w-8 h-8',
  overrideUrl,
}: {
  className?: string;
  overrideUrl?: string | null;
}) {
  const contextLogoUrl = useBrandLogo();
  const customLogoUrl = (overrideUrl !== undefined ? overrideUrl || '' : contextLogoUrl).trim();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [customLogoUrl]);

  if (customLogoUrl && !failed) {
    return (
      <img
        src={customLogoUrl}
        alt="NIMO FASHION logo"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${className} object-contain rounded-lg bg-white`}
      />
    );
  }

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="NIMO FASHION logo"
    >
      <rect width="64" height="64" rx="12" fill="#111111" />
      <rect x="3" y="3" width="58" height="58" rx="9.5" stroke="#FACC15" strokeWidth="2.2" />
      <text
        x="32"
        y="33"
        textAnchor="middle"
        fill="#FFFFFF"
        fontFamily="Outfit, sans-serif"
        fontWeight="800"
        fontSize="16.5"
        letterSpacing="1.6"
      >
        NIMO
      </text>
      <rect x="11" y="39" width="42" height="11" rx="2.5" fill="#FACC15" />
      <text
        x="32"
        y="47"
        textAnchor="middle"
        fill="#111111"
        fontFamily="Plus Jakarta Sans, sans-serif"
        fontWeight="800"
        fontSize="6.4"
        letterSpacing="1.8"
      >
        FASHION
      </text>
    </svg>
  );
}

/**
 * Full NIMO FASHION stacked wordmark lockup ("NIMO" bold above smaller "FASHION" in black, white & yellow).
 */
export function NimoWordmark({
  compact = false,
  variant = 'dark',
}: {
  compact?: boolean;
  variant?: 'dark' | 'light';
}) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <NimoLogo className={compact ? 'w-8 h-8 shrink-0' : 'w-10 h-10 shrink-0'} />
      <span className="flex flex-col items-start leading-none">
        <span
          className={`font-display font-extrabold tracking-[0.12em] ${
            compact ? 'text-base sm:text-lg' : 'text-xl sm:text-2xl'
          } ${variant === 'light' ? 'text-white' : 'text-[#111111]'}`}
        >
          NIMO
        </span>
        <span className="mt-0.5 px-1.5 py-[1px] rounded-[2px] bg-[#FACC15] text-[#111111] font-sans font-extrabold text-[8px] sm:text-[9px] tracking-[0.26em] uppercase">
          FASHION
        </span>
      </span>
    </span>
  );
}

/**
 * Subtle branded Splash Screen displayed briefly on app launch.
 */
export function NimoSplashScreen({ onSkip }: { onSkip: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 bg-[#111111] text-white flex flex-col items-center justify-center p-6"
      role="status"
      aria-label="Launching NIMO FASHION"
    >
      <div className="flex flex-col items-center gap-5 max-w-xs text-center">
        <div className="p-2 rounded-2xl border-2 border-[#FACC15] bg-[#18181B] shadow-2xl">
          <NimoLogo className="w-24 h-24" />
        </div>
        <div className="space-y-1.5">
          <p className="font-display text-3xl font-extrabold tracking-[0.18em] text-white">NIMO</p>
          <p className="inline-block px-3 py-1 bg-[#FACC15] text-[#111111] text-xs font-extrabold tracking-[0.34em] rounded-xs">
            FASHION
          </p>
        </div>
        <p className="text-xs text-[#A1A1AA] tracking-wide">Curated Apparel, Footwear & Lookbook Shopping</p>
        <div className="w-36 h-1 bg-[#27272A] rounded-full overflow-hidden">
          <div className="h-full bg-[#FACC15] animate-pulse w-2/3 rounded-full" />
        </div>
        <button
          type="button"
          onClick={onSkip}
          className="text-[11px] font-semibold text-[#FACC15] hover:underline cursor-pointer pt-1"
        >
          Enter Store →
        </button>
      </div>
    </div>
  );
}

interface FashionImageProps {
  src: string;
  alt: string;
  className?: string;
}

export function FashionImage({ src, alt, className = '' }: FashionImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#EFF4FF] to-[#E3EAF8] text-[#4B5563] p-4 text-center ${className}`}
      >
        <Shirt className="w-7 h-7 mb-2 text-[#2874F0]/70" strokeWidth={1.6} />
        <span className="text-xs font-medium line-clamp-2 max-w-[180px]">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
