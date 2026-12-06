import { Check, Copy, Gift, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch, formatMoney, formatShortDate } from '../api';

interface LuckyWheelViewProps {
  customerToken: string | null;
  onRequireLogin: () => void;
  onWalletCredited?: () => Promise<void> | void;
  onNotify: (msg: string) => void;
}

interface SpinHistoryItem {
  id: number;
  prize_label: string;
  coupon_code: string;
  spun_at: string;
}

const DEFAULT_SEGMENTS = ['10% OFF', '₹50 WIN MONEY', '15% OFF', '₹100 WIN MONEY', '20% OFF', '₹150 OFF'];
const SEGMENT_COLORS = ['#2874F0', '#FFFFFF', '#1D4ED8', '#EFF5FF', '#1E3A8A', '#F8FAFC'];

export function LuckyWheelView({ customerToken, onRequireLogin, onWalletCredited, onNotify }: LuckyWheelViewProps) {
  const [segments, setSegments] = useState<string[]>(DEFAULT_SEGMENTS);
  const [canSpin, setCanSpin] = useState(true);
  const [history, setHistory] = useState<SpinHistoryItem[]>([]);
  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [latestWin, setLatestWin] = useState<{
    prize_label: string;
    reward_type?: 'wallet_cash' | 'coupon';
    wallet_credit?: number;
    coupon_code: string | null;
    min_order_amount: number;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    if (!customerToken) {
      setCanSpin(true);
      setHistory([]);
      return;
    }
    apiFetch<{ can_spin: boolean; segments: string[]; history: SpinHistoryItem[] }>('/api/lucky-wheel/status', {
      token: customerToken,
    })
      .then((res) => {
        setCanSpin(res.can_spin);
        if (res.segments?.length) setSegments(res.segments);
        setHistory(res.history);
      })
      .catch(() => {});
  }, [customerToken]);

  const handleSpin = async () => {
    if (!customerToken) {
      onRequireLogin();
      return;
    }
    if (spinning || !canSpin) return;

    setSpinning(true);
    try {
      const res = await apiFetch<{
        segment_index: number;
        prize_label: string;
        reward_type?: 'wallet_cash' | 'coupon';
        wallet_credit?: number;
        coupon_code: string | null;
        min_order_amount: number;
      }>('/api/lucky-wheel/spin', {
        method: 'POST',
        token: customerToken,
      });

      const sliceAngle = 360 / segments.length;
      const targetAngle = 360 - (res.segment_index * sliceAngle + sliceAngle / 2);
      const extraSpins = 360 * 5;
      const nextRotation = rotation - (rotation % 360) + extraSpins + targetAngle;
      setRotation(nextRotation);

      setTimeout(async () => {
        setSpinning(false);
        setCanSpin(false);
        setLatestWin(res);
        setHistory((prev) => [
          {
            id: Date.now(),
            prize_label: res.prize_label,
            coupon_code: res.coupon_code || 'WALLET-WIN',
            spun_at: new Date().toISOString(),
          },
          ...prev,
        ]);
        if (res.reward_type === 'wallet_cash' && (res.wallet_credit || 0) > 0) {
          await onWalletCredited?.();
          onNotify(`Win Money! ${formatMoney(res.wallet_credit || 0)} credited to your NIMO Wallet!`);
        } else {
          onNotify(`You won ${res.prize_label}! Code: ${res.coupon_code}`);
        }
      }, 3600);
    } catch (err) {
      setSpinning(false);
      onNotify(err instanceof Error ? err.message : 'Unable to spin right now.');
    }
  };

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      onNotify(`Coupon ${code} copied.`);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      onNotify(`Coupon code: ${code}`);
    }
  };

  const sliceAngle = 360 / Math.max(1, segments.length);

  return (
    <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-6 space-y-6">
      <div className="bg-white border border-[#E4E7ED] rounded-lg p-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#2874F0]">Daily Rewards & Win Money</p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#212121] mt-0.5">NIMO Lucky Wheel</h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-6 bg-white border border-[#E4E7ED] rounded-lg p-6 sm:p-8 flex flex-col items-center justify-center gap-6">
          <div className="relative w-72 h-72 sm:w-80 sm:h-80">
            <div
              className="absolute -top-3 left-1/2 -translate-x-1/2 z-20 w-0 h-0 border-l-[10px] border-l-transparent border-r-[10px] border-r-transparent border-t-[18px] border-t-[#FB641B]"
              aria-hidden="true"
            />
            <svg
              viewBox="0 0 320 320"
              className="w-full h-full drop-shadow-sm"
              style={{
                transform: `rotate(${rotation}deg)`,
                transition: spinning ? 'transform 3.5s cubic-bezier(0.16, 1, 0.3, 1)' : 'none',
              }}
            >
              <circle cx="160" cy="160" r="156" fill="#2874F0" stroke="#1E3A8A" strokeWidth="4" />
              {segments.map((label, idx) => {
                const startDeg = idx * sliceAngle - 90;
                const endDeg = startDeg + sliceAngle;
                const startRad = (startDeg * Math.PI) / 180;
                const endRad = (endDeg * Math.PI) / 180;
                const x1 = 160 + 150 * Math.cos(startRad);
                const y1 = 160 + 150 * Math.sin(startRad);
                const x2 = 160 + 150 * Math.cos(endRad);
                const y2 = 160 + 150 * Math.sin(endRad);
                const bg = SEGMENT_COLORS[idx % SEGMENT_COLORS.length];
                const isDark = bg === '#2874F0' || bg === '#1D4ED8' || bg === '#1E3A8A';
                const midDeg = startDeg + sliceAngle / 2;
                return (
                  <g key={label + idx}>
                    <path
                      d={`M160,160 L${x1},${y1} A150,150 0 0,1 ${x2},${y2} Z`}
                      fill={bg}
                      stroke="#DBEAFE"
                      strokeWidth="1.2"
                    />
                    <text
                      x="160"
                      y="62"
                      fill={isDark ? '#FFFFFF' : '#1E3A8A'}
                      fontSize="11.5"
                      fontWeight="700"
                      textAnchor="middle"
                      transform={`rotate(${midDeg + 90}, 160, 160)`}
                    >
                      {label}
                    </text>
                  </g>
                );
              })}
              <circle cx="160" cy="160" r="24" fill="#FFFFFF" stroke="#2874F0" strokeWidth="3" />
              <text x="160" y="164" textAnchor="middle" fontSize="10" fontWeight="800" fill="#2874F0">
                NIMO
              </text>
            </svg>
          </div>

          <button
            type="button"
            disabled={spinning || (customerToken !== null && !canSpin)}
            onClick={handleSpin}
            className="px-8 py-3 bg-[#FB641B] text-white text-sm font-bold rounded-sm hover:bg-[#EA580C] disabled:bg-[#E5E7EB] disabled:text-[#6B7280] transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {!customerToken
              ? 'Sign In to Spin Wheel'
              : spinning
              ? 'Spinning...'
              : canSpin
              ? 'SPIN & WIN COUPON / MONEY'
              : 'Daily Spin Used (24h Cooldown)'}
          </button>
        </div>

        <div className="lg:col-span-6 space-y-4">
          {latestWin ? (
            <div className="bg-white border-2 border-[#2874F0] rounded-lg p-6 space-y-4">
              {latestWin.reward_type === 'wallet_cash' ? (
                <>
                  <div className="flex items-center gap-2 text-xs uppercase tracking-wider font-bold text-[#16A34A]">
                    <Wallet className="w-4 h-4" />
                    Win Money Credited to NIMO Wallet!
                  </div>
                  <h2 className="font-display text-3xl font-bold text-[#212121]">{latestWin.prize_label}</h2>
                  <p className="text-sm text-[#4B5563]">
                    <strong className="text-[#16A34A]">{formatMoney(latestWin.wallet_credit || 0)}</strong> has been
                    added straight to your genuine NIMO Wallet balance for future purchases.
                  </p>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-2 text-xs uppercase tracking-wider font-bold text-[#16A34A]">
                    <Gift className="w-4 h-4" />
                    One-Time Coupon Unlocked
                  </div>
                  <h2 className="font-display text-3xl font-bold text-[#212121]">{latestWin.prize_label}</h2>
                  <p className="text-sm text-[#4B5563]">
                    Valid on orders above {formatMoney(latestWin.min_order_amount)}. Redeemable once inside your
                    Checkout bag.
                  </p>
                  {latestWin.coupon_code && (
                    <div className="flex items-center justify-between gap-3 bg-[#EFF5FF] border border-[#BFDBFE] px-4 py-3 rounded-sm">
                      <span className="font-mono-num text-base font-bold text-[#2874F0]">
                        {latestWin.coupon_code}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyCode(latestWin.coupon_code!)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#2874F0] text-white text-xs font-semibold rounded-sm cursor-pointer"
                      >
                        {copiedCode === latestWin.coupon_code ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedCode === latestWin.coupon_code ? 'Copied' : 'Copy Code'}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="bg-white border border-[#E4E7ED] rounded-lg p-6 space-y-2">
              <h2 className="font-display text-xl font-bold text-[#212121]">
                Spin Daily for Coupons & Wallet Win Money
              </h2>
              <p className="text-sm text-[#4B5563] leading-relaxed">
                Every signed-in NIMO FASHION member receives one Lucky Wheel spin every 24 hours. Win instant checkout
                coupons or genuine Win Money cash credited straight to your NIMO Wallet.
              </p>
            </div>
          )}

          <div className="bg-white border border-[#E4E7ED] rounded-lg p-6 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#6B7280]">Your Lucky Wheel Rewards</h3>
            {history.length === 0 ? (
              <p className="text-sm text-[#6B7280]">
                {customerToken ? 'No spins recorded yet. Spin the wheel!' : 'Sign in to view your won rewards.'}
              </p>
            ) : (
              <div className="divide-y divide-[#F0F2F5]">
                {history.map((item) => {
                  const isWinMoney = item.coupon_code.startsWith('NIMO-WIN-') || item.coupon_code === 'WALLET-WIN';
                  return (
                    <div key={item.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-semibold text-[#212121]">{item.prize_label}</p>
                        <p className="text-[#6B7280]">{formatShortDate(item.spun_at)}</p>
                      </div>
                      {isWinMoney ? (
                        <span className="inline-flex items-center gap-1 font-mono-num px-2.5 py-1 bg-[#DCFCE7] text-[#166534] font-semibold rounded-sm">
                          <Wallet className="w-3 h-3" /> Credited to Wallet
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => copyCode(item.coupon_code)}
                          className="inline-flex items-center gap-1.5 font-mono-num px-2.5 py-1 border border-[#D1D5DB] rounded-sm hover:border-[#2874F0] cursor-pointer"
                        >
                          {item.coupon_code}
                          <Copy className="w-3 h-3 text-[#2874F0]" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
