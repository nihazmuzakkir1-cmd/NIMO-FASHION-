import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Maximize2,
  Minimize2,
  Printer,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { apiFetch, formatMoney, formatShortDate } from '../api';
import type { PaymentIntent, PaymentTransaction } from '../types';
import { NimoLogo } from './BrandMark';

interface UpiPaymentModalProps {
  open: boolean;
  title: string;
  referenceCode: string;
  customerToken: string;
  paymentIntent: PaymentIntent;
  customerName?: string;
  customerEmail?: string;
  customerMobile?: string;
  onClose: () => void;
  onPaymentVerified: (txn: PaymentTransaction) => void;
  onRetryPayment?: (nextUpiApp: string, nextUpiVpa: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

const UPI_APPS = ['Google Pay', 'PhonePe', 'Paytm', 'UPI ID'] as const;
const DEFAULT_QR_URL = '/assets/aistudio/Screenshot_2026-12-03-20-05-25-419_com.phonepe.app-edit_d3e23532.jpg';

export function UpiPaymentModal({
  open,
  title,
  referenceCode,
  customerToken,
  paymentIntent,
  customerName,
  customerEmail,
  customerMobile,
  onClose,
  onPaymentVerified,
  onRetryPayment,
  onNotify,
}: UpiPaymentModalProps) {
  const [status, setStatus] = useState<'Pending' | 'Paid' | 'Failed'>('Pending');
  const [statusMessage, setStatusMessage] = useState(
    'Payment Verification Pending. Scan the PhonePe / UPI QR scanner below or pay via your UPI app, then submit your UTR or check verification status.'
  );
  const [verifiedTxn, setVerifiedTxn] = useState<PaymentTransaction | null>(null);
  const [checking, setChecking] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [copiedVpa, setCopiedVpa] = useState(false);
  const [zoomedQr, setZoomedQr] = useState(false);
  const [utrInput, setUtrInput] = useState('');
  const [recordedUtr, setRecordedUtr] = useState('');
  const [retryApp, setRetryApp] = useState<string>(paymentIntent.upi_app || 'PhonePe');
  const [retryVpa, setRetryVpa] = useState('');

  if (!open) return null;

  const qrImageSrc = paymentIntent.merchant_qr_url || DEFAULT_QR_URL;

  const verifyWithServer = async (
    gatewayPayload?: {
      razorpay_payment_id: string;
      razorpay_order_id: string;
      razorpay_signature: string;
    },
    utrNumber?: string
  ) => {
    setChecking(true);
    try {
      const res = await apiFetch<{
        verified: boolean;
        status: 'Pending' | 'Paid' | 'Failed';
        transaction: PaymentTransaction;
        message?: string;
      }>('/api/payments/verify', {
        method: 'POST',
        token: customerToken,
        body: JSON.stringify({
          txn_id: paymentIntent.txn_id,
          utr_number: utrNumber || undefined,
          ...gatewayPayload,
        }),
      });

      setStatus(res.status);
      if (res.transaction?.gateway_payment_id) {
        setRecordedUtr(res.transaction.gateway_payment_id);
      }
      if (res.verified && res.status === 'Paid') {
        setVerifiedTxn(res.transaction);
        setStatusMessage('UPI payment verified by NIMO server.');
        onPaymentVerified(res.transaction);
      } else if (res.status === 'Failed') {
        setStatusMessage(res.message || 'UPI payment declined or verification failed.');
      } else {
        setStatusMessage(
          res.message ||
            'Payment Verification Pending. Awaiting UPI gateway webhook or merchant verification.'
        );
        if (utrNumber) {
          onNotify(`UTR ${utrNumber} attached for merchant verification.`);
          setUtrInput('');
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to verify payment status.';
      setStatusMessage(msg);
      onNotify(msg);
    } finally {
      setChecking(false);
    }
  };

  const launchRazorpayIfLoaded = () => {
    const rzpConstructor = (window as unknown as {
      Razorpay?: new (opts: Record<string, unknown>) => { open: () => void };
    }).Razorpay;

    if (!rzpConstructor || !paymentIntent.razorpay_key_id) return false;

    const rzp = new rzpConstructor({
      key: paymentIntent.razorpay_key_id,
      amount: paymentIntent.amount_paise,
      currency: paymentIntent.currency,
      name: paymentIntent.merchant_name || 'NIMO FASHION',
      description: `${title} (${referenceCode})`,
      order_id: paymentIntent.gateway_order_id,
      prefill: {
        name: customerName || '',
        email: customerEmail || '',
        contact: customerMobile || '',
      },
      theme: { color: '#111111' },
      handler: (response: {
        razorpay_payment_id: string;
        razorpay_order_id: string;
        razorpay_signature: string;
      }) => {
        verifyWithServer(response);
      },
    });
    rzp.open();
    return true;
  };

  const handleRetry = async () => {
    if (!onRetryPayment) return;
    setRetrying(true);
    try {
      await onRetryPayment(retryApp, retryVpa);
      setStatus('Pending');
      setVerifiedTxn(null);
      setRecordedUtr('');
      setStatusMessage('New UPI payment request generated. Scan QR or complete transfer and check status.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to restart UPI payment.');
    } finally {
      setRetrying(false);
    }
  };

  const handleCopyVpa = async () => {
    try {
      await navigator.clipboard.writeText(paymentIntent.merchant_vpa);
      setCopiedVpa(true);
      onNotify(`Merchant UPI ID ${paymentIntent.merchant_vpa} copied.`);
      setTimeout(() => setCopiedVpa(false), 2000);
    } catch {
      onNotify(`Merchant UPI ID: ${paymentIntent.merchant_vpa}`);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Online Payment Order Scanner"
    >
      <div className="bg-white border border-[#E4E7ED] rounded-xl w-full max-w-md overflow-hidden shadow-2xl my-auto">
        {/* Top Bar */}
        <div className="bg-[#111111] text-white px-5 py-4 flex items-center justify-between border-b-2 border-[#FACC15]">
          <div className="flex items-center gap-3">
            <NimoLogo className="w-8 h-8 shrink-0" />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#FACC15]">
                NIMO UPI Order Scanner
              </p>
              <h3 className="font-display text-base font-bold text-white">{title}</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment modal"
            className="w-8 h-8 rounded-sm bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {/* Summary Box */}
          <div className="bg-[#F8FAFC] border border-[#E4E7ED] rounded-md p-3.5 flex items-center justify-between gap-3">
            <div>
              <p className="text-[#6B7280]">Order / Ref</p>
              <p className="font-mono-num font-bold text-sm text-[#212121]">{referenceCode}</p>
              <p className="font-mono-num text-[11px] text-[#6B7280] mt-0.5">
                TXN: {paymentIntent.txn_id}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[#6B7280]">Payable</p>
              <p className="font-mono-num text-xl font-bold text-[#111111]">
                {formatMoney(paymentIntent.amount)}
              </p>
              <span className="inline-block px-2 py-0.5 bg-[#FEF9C3] text-[#854D0E] font-semibold rounded-xs mt-0.5">
                {paymentIntent.upi_app}
              </span>
            </div>
          </div>

          {status === 'Paid' && verifiedTxn ? (
            <div className="space-y-4">
              <div className="p-4 bg-[#F0FDF4] border border-[#BBF7D0] rounded-md space-y-2">
                <div className="flex items-center gap-2 text-[#16A34A] font-bold text-sm">
                  <CheckCircle2 className="w-5 h-5" />
                  Payment Confirmed & Verified
                </div>
                <p className="text-[#166534]">
                  Your UPI transaction is verified on our server. A confirmation receipt has been recorded to your account.
                </p>
              </div>

              {/* Printable Payment Receipt */}
              <div className="border border-[#E4E7ED] rounded-md p-4 space-y-2 bg-white">
                <div className="flex items-center justify-between border-b border-[#F0F2F5] pb-2">
                  <span className="font-bold text-[#111111]">PAYMENT RECEIPT</span>
                  <span className="font-mono-num text-[11px] text-[#16A34A] font-bold">PAID · INR</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Transaction ID</span>
                  <span className="font-mono-num font-semibold">{verifiedTxn.txn_id}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Gateway / UTR Ref</span>
                  <span className="font-mono-num font-semibold">
                    {verifiedTxn.gateway_payment_id || verifiedTxn.gateway_order_id}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Reference</span>
                  <span className="font-mono-num font-semibold">{verifiedTxn.reference_code}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">UPI Channel</span>
                  <span className="font-semibold">{verifiedTxn.upi_app}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Verified At</span>
                  <span>{formatShortDate(verifiedTxn.updated_at)}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[#F0F2F5] text-sm font-bold">
                  <span>Amount Paid</span>
                  <span className="font-mono-num text-[#111111]">{formatMoney(verifiedTxn.amount)}</span>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex-1 py-2.5 border border-[#D1D5DB] text-[#212121] font-semibold rounded-sm inline-flex items-center justify-center gap-1.5 hover:bg-[#F8FAFC] cursor-pointer"
                >
                  <Printer className="w-4 h-4" /> Print Receipt
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 py-2.5 bg-[#111111] text-[#FACC15] font-bold rounded-sm cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Online Payment Order QR Scanner */}
              <div className="border-2 border-[#111111] rounded-lg overflow-hidden bg-white">
                <div className="bg-[#111111] text-white px-3.5 py-2 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-bold text-[11px] uppercase tracking-wider text-[#FACC15]">
                    <QrCode className="w-3.5 h-3.5" /> Scan & Pay Exact {formatMoney(paymentIntent.amount)}
                  </span>
                  <div className="flex items-center gap-2">
                    <a
                      href={qrImageSrc}
                      download={`nimo-order-${referenceCode}-qr.jpg`}
                      className="inline-flex items-center gap-1 text-[11px] text-white/90 hover:text-[#FACC15]"
                    >
                      <Download className="w-3 h-3" /> Save QR
                    </a>
                    <button
                      type="button"
                      onClick={() => setZoomedQr((z) => !z)}
                      className="inline-flex items-center gap-1 text-[11px] text-[#FACC15] font-semibold cursor-pointer"
                    >
                      {zoomedQr ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
                      {zoomedQr ? 'Shrink' : 'Expand'}
                    </button>
                  </div>
                </div>

                <div className="p-4 flex flex-col items-center text-center bg-white space-y-2.5">
                  <div
                    className={`border border-[#E4E7ED] rounded-md p-2 bg-white shadow-xs transition-all ${
                      zoomedQr ? 'w-64 h-64' : 'w-44 h-44'
                    }`}
                  >
                    <img
                      src={qrImageSrc}
                      alt="NIMO FASHION PhonePe Payment QR Scanner"
                      className="w-full h-full object-contain rounded-xs"
                    />
                  </div>
                  <div className="space-y-0.5">
                    <p className="font-bold text-[#111111] text-xs">
                      Accepted: PhonePe · Google Pay · Paytm · BHIM UPI
                    </p>
                    <p className="text-[11px] text-[#6B7280]">
                      Scan with any UPI app to pay <strong>{formatMoney(paymentIntent.amount)}</strong> for{' '}
                      <span className="font-mono-num">{referenceCode}</span>
                    </p>
                  </div>
                </div>
              </div>

              {/* Status Banner */}
              <div
                className={`p-3 rounded-md border flex items-start gap-2.5 ${
                  status === 'Failed'
                    ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                    : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                }`}
              >
                {status === 'Failed' ? (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
                ) : (
                  <Clock className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
                )}
                <div className="space-y-0.5">
                  <p className="font-bold">
                    {status === 'Failed' ? 'Payment Failed' : 'Payment Verification Pending'}
                  </p>
                  <p className="leading-relaxed">{statusMessage}</p>
                  {recordedUtr && (
                    <p className="font-mono-num text-[11px] font-bold">
                      Recorded UTR / Ref: {recordedUtr}
                    </p>
                  )}
                </div>
              </div>

              {/* Attach UTR after scanning QR */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!utrInput.trim()) return;
                  verifyWithServer(undefined, utrInput.trim());
                }}
                className="flex gap-2"
              >
                <input
                  value={utrInput}
                  onChange={(e) => setUtrInput(e.target.value.toUpperCase())}
                  placeholder="Enter 12-digit UTR / Ref No. after scanning"
                  className="flex-1 px-3 py-2 border border-[#D1D5DB] rounded-sm font-mono-num bg-white"
                />
                <button
                  type="submit"
                  disabled={checking || !utrInput.trim()}
                  className="px-3.5 py-2 bg-[#111111] text-[#FACC15] font-bold rounded-sm disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  Submit UTR
                </button>
              </form>

              {/* Merchant VPA & UPI Intent */}
              <div className="border border-[#E4E7ED] rounded-md p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] text-[#6B7280]">Or pay via UPI ID</p>
                    <p className="font-mono-num font-bold text-[#212121]">
                      {paymentIntent.merchant_vpa}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyVpa}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#D1D5DB] rounded-sm font-semibold text-[#212121] hover:border-[#2874F0] cursor-pointer"
                  >
                    {copiedVpa ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedVpa ? 'Copied' : 'Copy UPI ID'}
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {paymentIntent.gateway_mode === 'razorpay' && paymentIntent.razorpay_key_id && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!launchRazorpayIfLoaded()) {
                          onNotify('Razorpay script unavailable; use QR scanner, UPI deep link, or check status.');
                        }
                      }}
                      className="flex-1 py-2 px-3 bg-[#2874F0] text-white font-bold rounded-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4" /> Razorpay UPI
                    </button>
                  )}

                  <a
                    href={paymentIntent.upi_intent_url}
                    className="flex-1 py-2 px-3 border border-[#111111] text-[#111111] font-bold rounded-sm inline-flex items-center justify-center gap-1.5 hover:bg-[#F8FAFC]"
                  >
                    <Smartphone className="w-4 h-4" />
                    Open {paymentIntent.upi_app}
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>

              {/* Verify Action */}
              <button
                type="button"
                disabled={checking}
                onClick={() => verifyWithServer()}
                className="w-full py-2.5 bg-[#2874F0] text-white font-bold rounded-sm hover:bg-[#1D5FD1] inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
                {checking ? 'Checking Server Status...' : 'Check Payment Verification Status'}
              </button>

              {/* Retry Section when Failed or customer wants to switch UPI app */}
              {onRetryPayment && (
                <div className="border-t border-[#F0F2F5] pt-3 space-y-2">
                  <p className="font-semibold text-[#212121]">Switch UPI App & Retry Payment</p>
                  <div className="grid grid-cols-4 gap-1.5">
                    {UPI_APPS.map((app) => (
                      <button
                        key={app}
                        type="button"
                        onClick={() => setRetryApp(app)}
                        className={`py-1.5 px-1 border rounded-sm font-semibold text-[11px] cursor-pointer ${
                          retryApp === app
                            ? 'bg-[#EFF5FF] border-[#2874F0] text-[#2874F0]'
                            : 'border-[#E4E7ED] text-[#4B5563]'
                        }`}
                      >
                        {app}
                      </button>
                    ))}
                  </div>
                  {retryApp === 'UPI ID' && (
                    <input
                      value={retryVpa}
                      onChange={(e) => setRetryVpa(e.target.value)}
                      placeholder="Enter your UPI ID (e.g. name@okicici)"
                      className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
                    />
                  )}
                  <button
                    type="button"
                    disabled={retrying}
                    onClick={handleRetry}
                    className="w-full py-2 border border-[#2874F0] text-[#2874F0] font-bold rounded-sm hover:bg-[#EFF5FF] cursor-pointer"
                  >
                    {retrying ? 'Creating Retry Intent...' : 'Retry UPI Payment'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
