export type UserRole = 'customer' | 'admin' | 'delivery';

export interface Category {
  id: number;
  name: string;
  slug: string;
  description: string;
  sort_order: number;
}

export interface ProductColor {
  name: string;
  hex: string;
}

export interface Product {
  id: number;
  name: string;
  slug: string;
  brand: string;
  category_id: number;
  category_name: string;
  category_slug: string;
  description: string;
  price: number;
  compare_at_price: number | null;
  discount_pct: number;
  stock: number;
  sizes: string[];
  colors: ProductColor[];
  image_url: string;
  gallery: string[];
  is_featured: boolean;
  is_new_arrival: boolean;
  is_trending: boolean;
  is_best_seller: boolean;
  views_count: number;
  likes_count: number;
  liked_by_me: boolean;
  is_active: boolean;
  avg_rating: number;
  review_count: number;
  created_at: string;
}

export interface Review {
  id: number;
  product_id?: number;
  product_name?: string;
  customer_name: string;
  rating: number;
  comment: string;
  created_at: string;
}

export interface Offer {
  id: number;
  title: string;
  subtitle: string;
  badge_text: string;
  discount_pct: number;
  category_slug: string;
  banner_image: string;
  is_active: boolean;
}

export interface Coupon {
  id: number;
  code: string;
  title: string;
  discount_type: 'percent' | 'flat' | 'wallet_cash';
  discount_value: number;
  min_order_amount: number;
  max_discount: number | null;
  is_one_time_per_user: boolean;
  is_single_global_use: boolean;
  owner_customer_id?: number | null;
  source?: string;
  is_active?: boolean;
  redeemed_by_me?: boolean;
  redemptions_count?: number;
  expires_at?: string | null;
}

export interface MembershipPlan {
  id: number;
  name: string;
  slug: string;
  price: number;
  discount_pct: number;
  validity_days: number;
  max_uses: number;
  shipping_perk: string;
  description: string;
  is_active: boolean;
  sort_order: number;
}

export interface CustomerUser {
  id: number;
  customer_code?: string;
  name: string;
  email: string | null;
  mobile: string | null;
  membership_tier: string;
  membership_plan_id?: number | null;
  membership_card_number: string | null;
  membership_discount_pct: number;
  membership_active: boolean;
  membership_expires_at?: string | null;
  membership_usage_limit?: number;
  membership_usage_count?: number;
  membership_is_valid_now?: boolean;
  membership_status_note?: string;
  reward_points: number;
  wallet_balance: number;
  delivery_boy_code?: string | null;
  delivery_approved?: boolean;
  delivery_boy_id?: number | null;
  is_blocked: boolean;
  created_at: string;
  orders_count?: number;
  total_spent?: number;
}

export interface AdminUser {
  id: number;
  name: string;
  email: string;
}

export interface DeliveryUser {
  id: number;
  delivery_boy_code?: string | null;
  customer_id?: number | null;
  name: string;
  email: string;
  mobile: string;
  vehicle_info: string;
  is_active?: boolean;
  active_orders?: number;
  created_at?: string;
}

export interface DeliveryApplication {
  id: number;
  customer_id: number;
  customer_code?: string;
  account_name?: string;
  account_email?: string | null;
  account_mobile?: string | null;
  full_name: string;
  mobile: string;
  email: string;
  city: string;
  vehicle_type: string;
  vehicle_info: string;
  license_number: string;
  notes: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  rejection_reason: string;
  delivery_boy_code: string | null;
  reviewed_by: string;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AutoCouponRule {
  id: number;
  name: string;
  trigger_event: string;
  discount_type: 'percent' | 'flat' | 'wallet_cash';
  discount_value: number;
  min_order_amount: number;
  max_discount: number | null;
  validity_days: number;
  is_enabled: boolean;
  total_issued: number;
  last_run_at: string | null;
  created_at: string;
}

export interface CartItem {
  id?: number;
  product_id: number;
  name: string;
  slug: string;
  brand?: string;
  price: number;
  compare_at_price: number | null;
  image_url: string;
  stock: number;
  size: string;
  color: string;
  quantity: number;
}

export interface Address {
  id: number;
  label: string;
  full_name: string;
  mobile: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  postal_code: string;
  is_default: boolean;
}

export interface OrderItem {
  id: number;
  product_id: number;
  product_name: string;
  product_image: string;
  size: string;
  color: string;
  unit_price: number;
  quantity: number;
}

export interface ReturnRequest {
  id: number;
  order_id: number;
  order_number: string;
  customer_id: number;
  customer_name?: string;
  customer_email?: string;
  customer_mobile?: string;
  reason: string;
  resolution: 'refund_wallet' | 'refund_original' | 'replacement';
  status: 'Requested' | 'Approved' | 'Picked Up' | 'Refunded' | 'Rejected';
  refund_amount: number;
  admin_note: string;
  created_at: string;
  updated_at: string;
}

export interface Order {
  id: number;
  order_number: string;
  customer_id: number;
  customer_name?: string;
  customer_email?: string;
  customer_mobile?: string;
  delivery_boy_id: number | null;
  delivery_boy_code?: string | null;
  delivery_boy_name?: string | null;
  delivery_boy_mobile?: string | null;
  status: 'Placed' | 'Confirmed' | 'Packed' | 'Shipped' | 'Out for Delivery' | 'Delivered' | 'Cancelled';
  payment_method: 'COD' | 'ONLINE' | 'WALLET';
  payment_status: 'Pending' | 'Paid' | 'Failed' | 'Refunded';
  payment_reference: string;
  payment_txn_id?: string;
  subtotal: number;
  membership_discount: number;
  coupon_code: string;
  coupon_discount: number;
  wallet_used: number;
  shipping_fee: number;
  total_amount: number;
  shipping_address: Address;
  estimated_delivery_date: string;
  tracking_note: string;
  cancellation_reason?: string;
  created_at: string;
  updated_at: string;
  items: OrderItem[];
  return_request?: ReturnRequest | null;
}

export interface PaymentIntent {
  txn_id: string;
  gateway_order_id: string;
  gateway_mode: 'razorpay' | 'upi_gateway';
  razorpay_key_id: string | null;
  amount: number;
  amount_paise: number;
  currency: string;
  upi_app: string;
  merchant_vpa: string;
  merchant_name: string;
  merchant_qr_url?: string;
  upi_intent_url: string;
}

export interface PaymentTransaction {
  id: number;
  txn_id: string;
  reference_type: 'order' | 'membership';
  reference_id: number;
  reference_code: string;
  customer_id: number;
  customer_name?: string;
  customer_email?: string;
  customer_mobile?: string;
  upi_app: string;
  upi_vpa: string;
  gateway_name: string;
  gateway_order_id: string;
  gateway_payment_id: string;
  amount: number;
  currency: string;
  status: 'Pending' | 'Paid' | 'Failed';
  verified_by: string;
  failure_reason: string;
  created_at: string;
  updated_at: string;
}

export interface SiteSettings {
  store_name: string;
  support_email: string;
  support_phone: string;
  free_shipping_threshold: number;
  standard_shipping_fee: number;
  upi_merchant_vpa: string;
  upi_merchant_name: string;
  upi_qr_image_url?: string;
  app_logo_url?: string;
  allow_customer_reels: boolean;
}

export interface WalletTransaction {
  id: number;
  type: 'credit' | 'debit';
  amount: number;
  description: string;
  reference_id: string;
  created_at: string;
}

export interface SupportTicket {
  id: number;
  customer_id: number;
  customer_name?: string;
  customer_email?: string;
  customer_mobile?: string;
  subject: string;
  category: string;
  order_number: string;
  message: string;
  status: 'Open' | 'In Progress' | 'Resolved';
  admin_reply: string;
  created_at: string;
  updated_at: string;
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export interface ReelItem {
  id: number;
  title: string;
  caption: string;
  media_url: string;
  media_type?: 'image' | 'video';
  status?: 'pending' | 'approved' | 'rejected';
  rejection_reason?: string;
  uploader_name?: string | null;
  uploader_email?: string | null;
  product_id: number | null;
  product_name?: string;
  product_slug?: string;
  product_brand?: string;
  product_price?: number;
  product_compare_at_price?: number | null;
  product_image?: string;
  product_stock?: number;
  product_sizes?: string[];
  product_colors?: ProductColor[];
  likes_count: number;
  shares_count: number;
  liked_by_me: boolean;
}

export interface PincodeInfo {
  serviceable: boolean;
  pincode: string;
  city_zone: string;
  estimated_days: number;
  estimated_date: string;
  cod_available: boolean;
  free_delivery_note: string;
}

export interface LuckyWheelSegmentConfig {
  id: number;
  label: string;
  discount_type: 'percent' | 'flat' | 'wallet_cash';
  discount_value: number;
  min_order_amount: number;
  max_discount: number;
  weight: number;
  is_active: boolean;
}
