import { AlertCircle, Award, Check, ShieldCheck, Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch, formatMoney, formatShortDate } from '../api';
import type { CustomerUser, MembershipPlan, PaymentIntent } from '../types';
import { NimoLogo } from './BrandMark';
import { UpiPaymentModal } from './UpiPaymentModal';

interface MembershipViewProps {
  customer: CustomerUser | null;
  customerToken: string | null;
  onRequireLogin: () => void;
  onMembershipUpdated: () => Promise<void> | void;
  onNotify: (msg: string) => void;
}

const UPI_APPS = ['Google Pay', 'PhonePe', 'Paytm', 'UPI ID'] as const;

export function MembershipView({
  customer,
  customerToken,
  onRequireLogin,
  onMembershipUpdated,
  onNotify,
}: MembershipViewProps) {
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [selectedPlan, setSelectedPlan] = useState<MembershipPlan | null>(null);
  const [upiApp, setUpiApp] = useState<string>('Google Pay');
  const [upiVpa, setUpiVpa] = useState('');
  const [buying, setBuying] = useState(false);

  const [pendingPayment, setPendingPayment] = useState<{
    plan: MembershipPlan;
    purchaseNumber: string;
    intent: PaymentIntent;
  } | null>(null);

  useEffect(() => {
    apiFetch<{ plans: MembershipPlan[] }>('/api/membership-plans')
      .then((res) => setPlans(res.plans || []))
      .catch(() => setPlans([]))
      .finally(() => setLoadingPlans(false));
  }, []);

  const tier = customer?.membership_tier || 'Standard';
  const cardBg =
    tier === 'Obsidian'
      ? 'bg-gradient-to-br from-[#0B0B0C] via-[#18181B] to-[#27272A] text-white border-[#FACC15]/60'
      : tier === 'Gold'
      ? 'bg-gradient-to-br from-[#111111] via-[#1F2937] to-[#374151] text-white border-[#FACC15]'
      : 'bg-gradient-to-br from-[#172337] to-[#2874F0] text-white border-[#1D5FD1]';

  const handleStartPurchase = async (plan: MembershipPlan) => {
    if (!customerToken || !customer) {
      onRequireLogin();
      return;
    }
    if (plan.price < 151) {
      onNotify('Minimum membership payment is ₹151.');
      return;
    }
    if (upiApp === 'UPI ID' && !upiVpa.trim().includes('@')) {
      onNotify('Enter a valid UPI ID (e.g. name@okicici).');
      return;
    }

    setBuying(true);
    try {
      const res = await apiFetch<{
        activated: boolean;
        purchase_number?: string;
        payment_intent?: PaymentIntent;
      }>('/api/memberships/purchase', {
        method: 'POST',
        token: customerToken,
        body: JSON.stringify({
          plan_id: plan.id,
          upi_app: upiApp,
          upi_vpa: upiApp === 'UPI ID' ? upiVpa.trim() : '',
        }),
      });

      if (res.activated) {
        await onMembershipUpdated();
        onNotify(`${plan.name} Membership activated on your account.`);
        setSelectedPlan(null);
      } else if (res.payment_intent && res.purchase_number) {
        setPendingPayment({
          plan,
          purchaseNumber: res.purchase_number,
          intent: res.payment_intent,
        });
        setSelectedPlan(null);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to initiate membership purchase.');
    } finally {
      setBuying(false);
    }
  };

  return (
    <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-6 space-y-6">
      <div className="bg-white border border-[#E4E7ED] rounded-lg p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2874F0]">NIMO Privilege Club</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#212121] mt-0.5">
            Membership Cards & Automatic Discounts
          </h1>
        </div>
        {customer && (
          <div className="text-xs text-right">
            <p className="font-semibold text-[#212121]">
              Usage: <span className="font-mono-num">{customer.membership_usage_count ?? 0}</span> /{' '}
              <span className="font-mono-num">{customer.membership_usage_limit ?? 100}</span> orders
            </p>
            {customer.membership_expires_at && (
              <p className="text-[#6B7280]">Valid until {formatShortDate(customer.membership_expires_at)}</p>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Card Preview */}
        <div className="lg:col-span-5 space-y-4">
          <div className={`p-7 border-2 rounded-xl shadow-lg aspect-[1.6/1] flex flex-col justify-between ${cardBg}`}>
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2.5">
                <NimoLogo className="w-8 h-8" />
                <div>
                  <span className="text-sm font-extrabold tracking-wider block leading-none">NIMO</span>
                  <span className="text-[9px] font-bold tracking-[0.26em] text-[#FACC15]">FASHION</span>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-xs bg-[#FACC15] text-[#111111] text-[10px] uppercase tracking-[0.15em] font-extrabold">
                {customer && customer.membership_is_valid_now
                  ? `${customer.membership_tier} Card`
                  : 'No Active Card'}
              </span>
            </div>

            <div className="space-y-1">
              <p className="text-[11px] opacity-80 uppercase tracking-wider">Card Number</p>
              <p className="font-mono-num text-lg sm:text-xl tracking-widest">
                {customer?.membership_card_number || 'PAID ACTIVATION REQUIRED'}
              </p>
            </div>

            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-[11px] opacity-80 uppercase tracking-wider">Member</p>
                <p className="text-sm font-bold">{customer?.name || 'Guest Shopper'}</p>
              </div>
              <div className="text-right">
                <p className="text-[11px] opacity-80 uppercase tracking-wider">Verified Benefit</p>
                <p className="font-mono-num text-sm font-bold text-[#FACC15]">
                  {customer
                    ? customer.membership_is_valid_now === false || !customer.membership_active
                      ? 'Inactive — From ₹151'
                      : `${customer.membership_discount_pct}% AUTO OFF · ${customer.reward_points} pts`
                    : 'Paid Plans From ₹151'}
                </p>
              </div>
            </div>
          </div>

          {customer && (!customer.membership_active || customer.membership_is_valid_now === false) && (
            <div className="p-3 bg-[#FFFBEB] border border-[#FDE68A] rounded-md text-xs text-[#92400E] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                {customer.membership_status_note || 'No free active membership card'}. Pay online (min ₹151) & complete
                Admin UPI verification to activate automatic checkout discounts.
              </span>
            </div>
          )}

          {!customer && (
            <button
              type="button"
              onClick={onRequireLogin}
              className="w-full py-3 bg-[#111111] text-[#FACC15] text-sm font-bold rounded-sm hover:bg-[#1F2937] cursor-pointer"
            >
              Sign In to Purchase Paid Membership Card
            </button>
          )}
        </div>

        {/* Dynamic Membership Plans with UPI Purchase */}
        <div className="lg:col-span-7 bg-white border border-[#E4E7ED] rounded-lg p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award className="w-5 h-5 text-[#2874F0]" />
              <h2 className="font-display text-xl font-bold text-[#212121]">Paid Membership Plans (Min ₹151)</h2>
            </div>
            <span className="text-xs text-[#16A34A] font-semibold inline-flex items-center gap-1">
              <ShieldCheck className="w-4 h-4" /> Online Pay + Admin Verified Activation
            </span>
          </div>

          {loadingPlans ? (
            <p className="text-xs text-[#6B7280]">Loading membership plans...</p>
          ) : plans.length === 0 ? (
            <p className="text-xs text-[#6B7280]">No active membership plans available right now.</p>
          ) : (
            <div className="divide-y divide-[#F0F2F5]">
              {plans.map((plan) => {
                const isCurrent =
                  customer?.membership_tier === plan.name && customer.membership_is_valid_now !== false;
                const isSelected = selectedPlan?.id === plan.id;
                return (
                  <div key={plan.id} className="py-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-bold text-[#212121]">NIMO {plan.name}</span>
                          <span className="font-mono-num text-xs font-bold px-2 py-0.5 bg-[#EFF5FF] text-[#2874F0] rounded-xs">
                            {plan.discount_pct}% OFF
                          </span>
                          {isCurrent && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#16A34A]">
                              <Check className="w-3.5 h-3.5" /> Active Plan
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#4B5563]">{plan.description}</p>
                        <p className="text-[11px] text-[#6B7280]">
                          Validity: {plan.validity_days} days · Up to {plan.max_uses} orders · {plan.shipping_perk}
                        </p>
                      </div>

                      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                        <p className="font-mono-num text-lg font-bold text-[#212121]">
                          {formatMoney(Math.max(151, plan.price))}
                        </p>
                        {!isCurrent && (
                          <button
                            type="button"
                            onClick={() => {
                              if (!customer) {
                                onRequireLogin();
                                return;
                              }
                              setSelectedPlan(isSelected ? null : plan);
                            }}
                            className="px-4 py-2 bg-[#111111] text-[#FACC15] text-xs font-bold rounded-sm hover:bg-[#1F2937] cursor-pointer whitespace-nowrap"
                          >
                            {isSelected ? 'Hide Payment' : 'Buy via UPI'}
                          </button>
                        )}
                      </div>
                    </div>

                    {isSelected && (
                      <div className="bg-[#F8FAFC] border border-[#E4E7ED] rounded-md p-4 space-y-3 text-xs">
                        <p className="font-bold text-[#212121] flex items-center gap-1.5">
                          <Smartphone className="w-4 h-4 text-[#2874F0]" />
                          Choose UPI App for {formatMoney(plan.price)} (Admin Verification Activates Card)
                        </p>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {UPI_APPS.map((app) => (
                            <button
                              key={app}
                              type="button"
                              onClick={() => setUpiApp(app)}
                              className={`py-2 px-2 border rounded-sm font-semibold cursor-pointer ${
                                upiApp === app
                                  ? 'bg-[#EFF5FF] border-[#2874F0] text-[#2874F0]'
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
                        <button
                          type="button"
                          disabled={buying}
                          onClick={() => handleStartPurchase(plan)}
                          className="w-full py-2.5 bg-[#2874F0] text-white font-bold rounded-sm hover:bg-[#1D5FD1] disabled:opacity-50 cursor-pointer"
                        >
                          {buying ? 'Creating UPI Payment...' : `Proceed to Pay ${formatMoney(plan.price)} via ${upiApp}`}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {pendingPayment && customerToken && (
        <UpiPaymentModal
          open
          title={`${pendingPayment.plan.name} Membership Card`}
          referenceCode={pendingPayment.purchaseNumber}
          customerToken={customerToken}
          paymentIntent={pendingPayment.intent}
          customerName={customer?.name}
          customerEmail={customer?.email || undefined}
          customerMobile={customer?.mobile || undefined}
          onClose={() => setPendingPayment(null)}
          onPaymentVerified={async () => {
            await onMembershipUpdated();
            onNotify(`${pendingPayment.plan.name} Membership verified and activated!`);
          }}
          onRetryPayment={async (nextApp, nextVpa) => {
            const res = await apiFetch<{
              purchase_number: string;
              payment_intent: PaymentIntent;
            }>('/api/memberships/purchase', {
              method: 'POST',
              token: customerToken,
              body: JSON.stringify({
                plan_id: pendingPayment.plan.id,
                upi_app: nextApp,
                upi_vpa: nextVpa,
              }),
            });
            setPendingPayment({
              plan: pendingPayment.plan,
              purchaseNumber: res.purchase_number,
              intent: res.payment_intent,
            });
          }}
          onNotify={onNotify}
        />
      )}
    </section>
  );
}
