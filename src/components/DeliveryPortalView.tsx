import { CheckCircle2, LogOut, MapPin, Package, ShieldCheck, Truck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch, formatMoney, formatShortDate } from '../api';
import type { CustomerUser, DeliveryUser, Order } from '../types';
import { NimoLogo, NimoWordmark } from './BrandMark';

interface DeliveryPortalViewProps {
  deliveryToken: string | null;
  deliveryUser: DeliveryUser | null;
  customer?: CustomerUser | null;
  customerToken?: string | null;
  onOpenAccountDelivery?: () => void;
  onDeliveryAuth: (token: string, user: DeliveryUser) => void;
  onDeliveryLogout: () => void;
  onNotify: (msg: string) => void;
}

export function DeliveryPortalView({
  deliveryToken,
  deliveryUser,
  customer,
  customerToken,
  onOpenAccountDelivery,
  onDeliveryAuth,
  onDeliveryLogout,
  onNotify,
}: DeliveryPortalViewProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [serverDeliveryCode, setServerDeliveryCode] = useState<string | null>(null);
  const [noteByOrder, setNoteByOrder] = useState<Record<number, string>>({});

  const isCustomerPartner = Boolean(
    !deliveryToken && customerToken && customer?.delivery_approved && customer?.delivery_boy_code
  );
  const activeToken = deliveryToken || (isCustomerPartner ? customerToken || null : null);

  const loadAssignedOrders = async (token: string) => {
    try {
      const res = await apiFetch<{ delivery_boy_code?: string | null; orders: Order[] }>('/api/delivery/orders', {
        token,
      });
      setOrders(res.orders);
      if (res.delivery_boy_code) setServerDeliveryCode(res.delivery_boy_code);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load assigned orders.');
    }
  };

  useEffect(() => {
    if (activeToken) loadAssignedOrders(activeToken);
  }, [activeToken]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const res = await apiFetch<{ token: string; user: DeliveryUser }>('/api/delivery/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      onDeliveryAuth(res.token, res.user);
      onNotify(`Signed in as ${res.user.name}.`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid credentials.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleStatusUpdate = async (orderId: number, status: 'Shipped' | 'Out for Delivery' | 'Delivered') => {
    if (!activeToken) return;
    try {
      await apiFetch(`/api/delivery/orders/${orderId}`, {
        method: 'PATCH',
        token: activeToken,
        body: JSON.stringify({
          status,
          tracking_note: noteByOrder[orderId]?.trim() || `Delivery partner updated status to ${status}.`,
        }),
      });
      onNotify(`Order updated to ${status}.`);
      loadAssignedOrders(activeToken);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update order.');
    }
  };

  if (!activeToken) {
    return (
      <section className="max-w-md mx-auto px-4 py-10 space-y-4">
        {customer && customerToken && onOpenAccountDelivery && (
          <div className="bg-[#EFF5FF] border border-[#BFDBFE] rounded-lg p-4 text-xs space-y-2.5">
            <div className="flex items-center gap-2 font-bold text-[#1E3A8A]">
              <ShieldCheck className="w-4 h-4 text-[#2874F0]" />
              Signed in as {customer.name} ({customer.customer_code || `CUST-${customer.id}`})
            </div>
            <p className="text-[#374151]">
              Want to become a NIMO Delivery Boy using your existing customer account? Apply inside your Account and wait
              for Admin approval to unlock your automatic Delivery Boy ID.
            </p>
            <button
              type="button"
              onClick={onOpenAccountDelivery}
              className="w-full py-2 bg-[#111111] text-[#FACC15] font-bold rounded-sm cursor-pointer"
            >
              Apply / Check Delivery Application Status →
            </button>
          </div>
        )}

        <div className="bg-white border border-[#E4E7ED] rounded-lg overflow-hidden shadow-xs">
          <div className="bg-[#111111] text-white p-6 space-y-2 border-b-2 border-[#FACC15]">
            <NimoWordmark compact variant="light" />
            <div className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-[#FACC15] pt-1">
              <Truck className="w-3.5 h-3.5" /> NIMO Logistics
            </div>
            <h1 className="font-display text-2xl font-bold">Delivery Partner Login</h1>
            <p className="text-xs text-[#D4D4D8]">
              Sign in with your approved customer credentials or Store Admin driver account.
            </p>
          </div>

          <form onSubmit={handleLogin} className="p-6 space-y-4">
            {authError && (
              <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626] rounded-sm">
                {authError}
              </div>
            )}
            <div className="space-y-1">
              <label className="text-xs font-semibold">Email or Mobile Number</label>
              <input
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="driver@nimofashion.com or mobile"
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold">Password</label>
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-sm"
              />
            </div>
            <button
              type="submit"
              disabled={authBusy}
              className="w-full py-3 bg-[#2874F0] text-white text-sm font-bold rounded-sm cursor-pointer"
            >
              {authBusy ? 'Signing In...' : 'Sign In to Delivery Dashboard'}
            </button>
          </form>
        </div>
      </section>
    );
  }

  const displayDeliveryCode =
    serverDeliveryCode || deliveryUser?.delivery_boy_code || customer?.delivery_boy_code || null;
  const displayName = deliveryUser?.name || customer?.name || 'Delivery Partner';
  const displaySubtitle =
    deliveryUser?.vehicle_info || deliveryUser?.mobile || customer?.mobile || customer?.email || 'Verified Partner';

  return (
    <section className="max-w-5xl mx-auto px-3 sm:px-6 lg:px-8 py-6 space-y-5">
      <div className="bg-white border border-[#E4E7ED] rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <NimoLogo className="w-10 h-10 shrink-0" />
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {displayDeliveryCode && (
                <span className="font-mono-num font-bold bg-[#111111] text-[#FACC15] px-2 py-0.5 rounded-xs">
                  Delivery Boy ID: {displayDeliveryCode}
                </span>
              )}
              {isCustomerPartner && customer?.customer_code && (
                <span className="font-mono-num font-semibold bg-[#EFF5FF] text-[#2874F0] px-2 py-0.5 rounded-xs">
                  Customer ID: {customer.customer_code}
                </span>
              )}
              <span className="font-semibold uppercase tracking-wider text-[#2874F0]">
                {displayName} · {displaySubtitle}
              </span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#212121] mt-1">
              Assigned Deliveries ({orders.length})
            </h1>
          </div>
        </div>
        {deliveryToken ? (
          <button
            type="button"
            onClick={onDeliveryLogout}
            className="inline-flex items-center gap-1.5 px-4 py-2 border border-[#D1D5DB] text-xs font-semibold rounded-sm cursor-pointer self-start"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        ) : (
          onOpenAccountDelivery && (
            <button
              type="button"
              onClick={onOpenAccountDelivery}
              className="inline-flex items-center gap-1.5 px-4 py-2 border border-[#2874F0] text-[#2874F0] text-xs font-semibold rounded-sm cursor-pointer self-start"
            >
              My Account &amp; ID
            </button>
          )
        )}
      </div>

      {orders.length === 0 ? (
        <div className="bg-white border border-[#E4E7ED] rounded-lg p-12 text-center space-y-2">
          <Package className="w-8 h-8 mx-auto text-[#9CA3AF]" />
          <p className="text-sm font-semibold text-[#212121]">No orders assigned yet.</p>
          <p className="text-xs text-[#6B7280]">Assigned orders from the Admin Dashboard appear here immediately.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <div key={order.id} className="bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0F2F5] pb-3">
                <div>
                  <p className="font-mono-num text-sm font-bold text-[#212121]">
                    {order.order_number} · {order.status}
                  </p>
                  <p className="text-[#6B7280]">
                    {formatShortDate(order.created_at)} · Payment:{' '}
                    {order.payment_method === 'COD' && order.payment_status !== 'Paid'
                      ? `Collect ${formatMoney(order.total_amount)} (COD)`
                      : `${order.payment_method} (${order.payment_status})`}
                  </p>
                </div>
                <span className="font-mono-num text-base font-bold text-[#2874F0]">
                  {formatMoney(order.total_amount)}
                </span>
              </div>

              <div className="flex items-start gap-2 text-[#4B5563]">
                <MapPin className="w-4 h-4 shrink-0 mt-0.5 text-[#2874F0]" />
                <div>
                  <p className="font-semibold text-[#212121]">
                    {order.shipping_address.full_name} ({order.shipping_address.mobile})
                  </p>
                  <p>
                    {order.shipping_address.line1}, {order.shipping_address.city}, {order.shipping_address.state}{' '}
                    {order.shipping_address.postal_code}
                  </p>
                </div>
              </div>

              {order.status !== 'Delivered' && order.status !== 'Cancelled' ? (
                <div className="flex flex-col sm:flex-row gap-2 pt-2">
                  <input
                    value={noteByOrder[order.id] ?? ''}
                    onChange={(e) => setNoteByOrder({ ...noteByOrder, [order.id]: e.target.value })}
                    placeholder="Optional delivery note (e.g. Left at front desk)"
                    className="flex-1 px-3 py-2 border border-[#D1D5DB] rounded-sm"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleStatusUpdate(order.id, 'Shipped')}
                      className="px-3.5 py-2 border border-[#D1D5DB] text-[#212121] font-semibold rounded-sm cursor-pointer"
                    >
                      Shipped
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStatusUpdate(order.id, 'Out for Delivery')}
                      className="px-3.5 py-2 border border-[#2874F0] text-[#2874F0] font-semibold rounded-sm cursor-pointer"
                    >
                      Out for Delivery
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStatusUpdate(order.id, 'Delivered')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#16A34A] text-white font-semibold rounded-sm cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Mark Delivered
                    </button>
                  </div>
                </div>
              ) : (
                <p className="inline-flex items-center gap-1.5 font-bold text-[#16A34A]">
                  <CheckCircle2 className="w-4 h-4" /> Completed ({order.status})
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
