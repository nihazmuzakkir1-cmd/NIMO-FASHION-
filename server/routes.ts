import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import { db } from './db.ts';
import {
  type AuthenticatedRequest,
  generateMembershipCardNumber,
  hashPassword,
  normalizeEmail,
  normalizeMobile,
  optionalAuth,
  requireRole,
  signToken,
  verifyPassword,
} from './auth.ts';

export const apiRouter = express.Router();

const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');
const ALLOWED_IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_VIDEO_EXT = new Set(['.mp4', '.webm', '.mov']);
const ALLOWED_VIDEO_MIME = new Set(['video/mp4', 'video/webm', 'video/quicktime']);

function createUploadMiddleware(subDir: 'products' | 'reels', allowVideo: boolean, maxBytes: number) {
  const targetDir = path.resolve(UPLOADS_ROOT, subDir);
  fs.mkdirSync(targetDir, { recursive: true });

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, targetDir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.bin';
      const safeExt =
        ALLOWED_IMAGE_EXT.has(ext) || (allowVideo && ALLOWED_VIDEO_EXT.has(ext))
          ? ext
          : allowVideo && file.mimetype.startsWith('video/')
          ? '.mp4'
          : '.jpg';
      const filename = `${crypto.randomUUID()}${safeExt}`;
      const resolved = path.resolve(targetDir, filename);
      if (!resolved.startsWith(targetDir + path.sep)) {
        cb(new Error('Invalid upload destination.'), '');
        return;
      }
      cb(null, filename);
    },
  });

  return multer({
    storage,
    limits: { fileSize: maxBytes, files: 8 },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const mimeOk =
        ALLOWED_IMAGE_MIME.has(file.mimetype) || (allowVideo && ALLOWED_VIDEO_MIME.has(file.mimetype));
      const extOk =
        !ext || ALLOWED_IMAGE_EXT.has(ext) || (allowVideo && ALLOWED_VIDEO_EXT.has(ext));
      if (!mimeOk || !extOk) {
        cb(
          new Error(
            allowVideo
              ? 'Only MP4/WEBM/MOV videos and JPG/PNG/WEBP images are allowed.'
              : 'Only JPG, PNG, and WEBP product photos are allowed.'
          )
        );
        return;
      }
      cb(null, true);
    },
  });
}

const uploadProductImages = createUploadMiddleware('products', false, 8 * 1024 * 1024);
const uploadReelMedia = createUploadMiddleware('reels', true, 35 * 1024 * 1024);

function isValidUrlOrLocalImage(url: string): boolean {
  if (!url) return false;
  if (
    url.startsWith('/src/assets/') ||
    url.startsWith('/assets/') ||
    url.startsWith('/uploads/products/') ||
    url.startsWith('/uploads/reels/')
  ) {
    return !url.includes('..');
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function getSiteSettingsMap(): Record<string, string> {
  const rows = db.prepare('SELECT key, value FROM site_settings').all() as { key: string; value: string }[];
  const out: Record<string, string> = {
    store_name: 'NIMO FASHION',
    app_logo_url: '',
    support_email: 'support@nimofashion.com',
    support_phone: '+91 80 4568 9200',
    free_shipping_threshold: '999',
    standard_shipping_fee: '79',
    upi_merchant_vpa: process.env.NIMO_UPI_VPA?.trim() || 'nimofashion@icici',
    upi_merchant_name: 'NIMO FASHION',
    allow_customer_reels: 'true',
  };
  for (const r of rows) out[r.key] = r.value;
  return out;
}

function evaluateVerifiedMembership(row: Record<string, unknown>) {
  const activeFlag = Boolean(row.membership_active);
  const pct = Number(row.membership_discount_pct || 0);
  const expiresAt = row.membership_expires_at ? String(row.membership_expires_at) : null;
  const notExpired = !expiresAt || new Date(expiresAt).getTime() > Date.now();
  const limit = Number(row.membership_usage_limit || 100);
  const used = Number(row.membership_usage_count || 0);
  const withinLimit = used < limit;
  const eligible = activeFlag && pct > 0 && notExpired && withinLimit;

  let reason = '';
  if (!activeFlag) reason = 'Membership card is paused';
  else if (!notExpired) reason = 'Membership validity expired';
  else if (!withinLimit) reason = 'Membership usage limit reached';

  return {
    eligible,
    discount_pct: eligible ? pct : 0,
    expires_at: expiresAt,
    usage_limit: limit,
    usage_count: used,
    reason,
  };
}

function parseJsonArray<T>(raw: string | null | undefined, fallback: T[]): T[] {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function createNotification(customerId: number, title: string, message: string): void {
  db.prepare(
    'INSERT INTO notifications (customer_id, title, message, is_read, created_at) VALUES (?, ?, ?, 0, ?)'
  ).run(customerId, title, message, new Date().toISOString());
}

function computeEstimatedDelivery(days = 4): string {
  const target = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return target.toLocaleDateString('en-IN', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function formatInr(amount: number): string {
  const num = Number(amount || 0);
  const isWhole = Math.abs(num - Math.round(num)) < 0.005;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(num);
}

function mapProductRow(row: Record<string, unknown>) {
  const price = Number(row.price);
  const compareAt = row.compare_at_price != null ? Number(row.compare_at_price) : null;
  const discountPct =
    compareAt && compareAt > price ? Math.round(((compareAt - price) / compareAt) * 100) : 0;

  return {
    id: Number(row.id),
    name: String(row.name),
    slug: String(row.slug),
    brand: row.brand ? String(row.brand) : 'NIMO Studio',
    category_id: Number(row.category_id),
    category_name: row.category_name ? String(row.category_name) : '',
    category_slug: row.category_slug ? String(row.category_slug) : '',
    description: String(row.description),
    price,
    compare_at_price: compareAt,
    discount_pct: discountPct,
    stock: Number(row.stock),
    sizes: parseJsonArray<string>(row.sizes_json as string, []),
    colors: parseJsonArray<{ name: string; hex: string }>(row.colors_json as string, []),
    image_url: String(row.image_url),
    gallery: parseJsonArray<string>(row.gallery_json as string, []),
    is_featured: Boolean(row.is_featured),
    is_new_arrival: Boolean(row.is_new_arrival),
    is_trending: Boolean(row.is_trending),
    is_best_seller: Boolean(row.is_best_seller),
    views_count: Number(row.views_count || 0),
    likes_count: Number(row.likes_count || 0),
    liked_by_me: Boolean(row.liked_by_me),
    is_active: Boolean(row.is_active),
    avg_rating: row.avg_rating != null ? Number(Number(row.avg_rating).toFixed(1)) : 0,
    review_count: row.review_count != null ? Number(row.review_count) : 0,
    created_at: String(row.created_at),
  };
}

function sanitizeCustomer(row: Record<string, unknown>) {
  const membership = evaluateVerifiedMembership(row);
  const id = Number(row.id);
  const customerCode = row.customer_code
    ? String(row.customer_code)
    : `CUST-${String(id).padStart(5, '0')}`;
  return {
    id,
    customer_code: customerCode,
    name: String(row.name),
    email: row.email ? String(row.email) : null,
    mobile: row.mobile ? String(row.mobile) : null,
    membership_tier: String(row.membership_tier),
    membership_plan_id: row.membership_plan_id != null ? Number(row.membership_plan_id) : null,
    membership_card_number: row.membership_card_number ? String(row.membership_card_number) : null,
    membership_discount_pct: Number(row.membership_discount_pct || 0),
    membership_active: Boolean(row.membership_active),
    membership_expires_at: membership.expires_at,
    membership_usage_limit: membership.usage_limit,
    membership_usage_count: membership.usage_count,
    membership_is_valid_now: membership.eligible,
    membership_status_note: membership.reason,
    reward_points: Number(row.reward_points || 0),
    wallet_balance: Number(Number(row.wallet_balance || 0).toFixed(2)),
    delivery_boy_code: row.delivery_boy_code ? String(row.delivery_boy_code) : null,
    delivery_approved: Boolean(row.delivery_approved),
    delivery_boy_id: row.delivery_boy_id != null ? Number(row.delivery_boy_id) : null,
    is_blocked: Boolean(row.is_blocked),
    created_at: String(row.created_at),
  };
}

function issueAutoCouponForCustomer(
  rule: Record<string, unknown>,
  customerId: number,
  now: string
): string {
  const code = `NIMO-AUTO-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const validityDays = Math.max(1, Number(rule.validity_days || 14));
  const expiresAt = new Date(Date.now() + validityDays * 24 * 60 * 60 * 1000).toISOString();
  const discountType = String(rule.discount_type);
  const discountValue = Number(rule.discount_value || 0);
  const minOrder = Number(rule.min_order_amount || 0);
  const maxDiscount = rule.max_discount != null ? Number(rule.max_discount) : null;

  db.prepare(`
    INSERT INTO coupons (
      code, title, discount_type, discount_value, min_order_amount, max_discount,
      is_one_time_per_user, is_single_global_use, owner_customer_id, source, is_active, expires_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?, 1, ?, ?)
  `).run(
    code,
    String(rule.name),
    discountType,
    discountValue,
    minOrder,
    maxDiscount,
    customerId,
    `auto_${String(rule.trigger_event)}`,
    expiresAt,
    now
  );

  db.prepare('UPDATE auto_coupon_rules SET total_issued = total_issued + 1, last_run_at = ? WHERE id = ?').run(
    now,
    Number(rule.id)
  );

  createNotification(
    customerId,
    `Auto Coupon Unlocked: ${code}`,
    discountType === 'wallet_cash'
      ? `Redeem ${code} in Account → Wallet to add ${formatInr(discountValue)} Win Money!`
      : `${String(rule.name)} — use code ${code} at checkout.`
  );
  return code;
}

// ============================================================================
// Health, Storefront, Search & PIN Code Serviceability
// ============================================================================

apiRouter.get('/health', (_req: Request, res: Response) => {
  res.json({ ok: true, brand: 'NIMO FASHION' });
});

apiRouter.get('/pincode/:code', (req: Request, res: Response) => {
  const code = String(req.params.code || '').replace(/\D/g, '');
  if (code.length < 5 || code.length > 6) {
    res.status(400).json({ error: 'Enter a valid 5 or 6 digit PIN / ZIP code.' });
    return;
  }
  const firstDigit = Number(code[0]);
  const isExpressZone = [1, 4, 5, 6].includes(firstDigit);
  const days = isExpressZone ? 2 : 4;
  const zoneNames: Record<number, string> = {
    1: 'North Metro Express Hub',
    2: 'Northern Regional Hub',
    3: 'West Express Hub',
    4: 'Mumbai / West Metro Hub',
    5: 'Bengaluru / South Metro Hub',
    6: 'Chennai / South Coastal Hub',
    7: 'East Regional Hub',
    8: 'Central Dispatch Hub',
    9: 'Pacific / West Dispatch',
    0: 'East Coast Express Hub',
  };

  res.json({
    serviceable: true,
    pincode: code,
    city_zone: zoneNames[firstDigit] || 'Standard Delivery Zone',
    estimated_days: days,
    estimated_date: computeEstimatedDelivery(days),
    cod_available: true,
    free_delivery_note: 'Free delivery on orders ₹999+ or Gold/Obsidian Members',
  });
});

apiRouter.get('/settings', (_req: Request, res: Response) => {
  const s = getSiteSettingsMap();
  res.json({
    settings: {
      store_name: s.store_name,
      app_logo_url: s.app_logo_url || '',
      support_email: s.support_email,
      support_phone: s.support_phone,
      free_shipping_threshold: Number(s.free_shipping_threshold || 999),
      standard_shipping_fee: Number(s.standard_shipping_fee || 79),
      upi_merchant_vpa: s.upi_merchant_vpa,
      upi_merchant_name: s.upi_merchant_name,
      upi_qr_image_url:
        s.upi_qr_image_url || '/assets/aistudio/Screenshot_2026-12-03-20-05-25-419_com.phonepe.app-edit_d3e23532.jpg',
      allow_customer_reels: s.allow_customer_reels !== 'false',
    },
  });
});

apiRouter.get('/membership-plans', (_req: Request, res: Response) => {
  const plans = db
    .prepare('SELECT * FROM membership_plans WHERE is_active = 1 ORDER BY sort_order ASC, price ASC, id ASC')
    .all() as Record<string, unknown>[];
  res.json({
    plans: plans.map((p) => ({
      ...p,
      is_active: Boolean(p.is_active),
    })),
  });
});

apiRouter.get('/storefront', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  const categories = db
    .prepare('SELECT id, name, slug, description, sort_order FROM categories ORDER BY sort_order ASC, id ASC')
    .all();

  const offers = db
    .prepare('SELECT * FROM offers WHERE is_active = 1 ORDER BY id DESC')
    .all();

  const customerId = req.auth?.role === 'customer' ? req.auth.sub : null;

  const productsRaw = db
    .prepare(`
      SELECT p.*, c.name as category_name, c.slug as category_slug,
        COALESCE((SELECT AVG(rating) FROM reviews r WHERE r.product_id = p.id), 0) as avg_rating,
        (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id) as review_count,
        ${customerId ? 'EXISTS(SELECT 1 FROM product_likes pl WHERE pl.product_id = p.id AND pl.customer_id = ?) as liked_by_me' : '0 as liked_by_me'}
      FROM products p
      JOIN categories c ON p.category_id = c.id
      WHERE p.is_active = 1
      ORDER BY p.is_featured DESC, p.id DESC
    `)
    .all(...(customerId ? [customerId] : [])) as Record<string, unknown>[];

  const publicCoupons = db
    .prepare(`
      SELECT id, code, title, discount_type, discount_value, min_order_amount, max_discount, expires_at
      FROM coupons
      WHERE is_active = 1 AND owner_customer_id IS NULL AND source = 'admin'
      ORDER BY id DESC
    `)
    .all();

  const reelsRaw = db
    .prepare(`
      SELECT r.*, cust.name as uploader_name,
        p.name as product_name, p.slug as product_slug, p.price as product_price,
        p.compare_at_price as product_compare_at_price, p.image_url as product_image,
        p.brand as product_brand, p.stock as product_stock, p.sizes_json as product_sizes_json,
        p.colors_json as product_colors_json,
        ${customerId ? 'EXISTS(SELECT 1 FROM reel_likes rl WHERE rl.reel_id = r.id AND rl.customer_id = ?) as liked_by_me' : '0 as liked_by_me'}
      FROM reels r
      LEFT JOIN customers cust ON r.customer_id = cust.id
      LEFT JOIN products p ON r.product_id = p.id
      WHERE r.is_active = 1 AND r.status = 'approved'
      ORDER BY r.id DESC
    `)
    .all(...(customerId ? [customerId] : [])) as Record<string, unknown>[];

  let recentlyViewed: ReturnType<typeof mapProductRow>[] = [];
  let searchHistory: string[] = [];
  if (customerId) {
    const rvRows = db
      .prepare(`
        SELECT p.*, c.name as category_name, c.slug as category_slug,
          COALESCE((SELECT AVG(rating) FROM reviews r WHERE r.product_id = p.id), 0) as avg_rating,
          (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id) as review_count,
          EXISTS(SELECT 1 FROM product_likes pl WHERE pl.product_id = p.id AND pl.customer_id = ?) as liked_by_me
        FROM recently_viewed rv
        JOIN products p ON rv.product_id = p.id
        JOIN categories c ON p.category_id = c.id
        WHERE rv.customer_id = ? AND p.is_active = 1
        ORDER BY rv.viewed_at DESC
        LIMIT 8
      `)
      .all(customerId, customerId) as Record<string, unknown>[];
    recentlyViewed = rvRows.map(mapProductRow);

    const shRows = db
      .prepare('SELECT query FROM search_history WHERE customer_id = ? ORDER BY id DESC LIMIT 8')
      .all(customerId) as { query: string }[];
    searchHistory = Array.from(new Set(shRows.map((s) => s.query)));
  }

  const s = getSiteSettingsMap();

  res.json({
    categories,
    offers,
    products: productsRaw.map(mapProductRow),
    coupons: publicCoupons,
    reels: reelsRaw.map((r) => ({
      ...r,
      liked_by_me: Boolean(r.liked_by_me),
      product_sizes: parseJsonArray<string>(r.product_sizes_json as string, ['M']),
      product_colors: parseJsonArray<{ name: string; hex: string }>(r.product_colors_json as string, []),
    })),
    recently_viewed: recentlyViewed,
    search_history: searchHistory,
    settings: {
      store_name: s.store_name,
      app_logo_url: s.app_logo_url || '',
      support_email: s.support_email,
      support_phone: s.support_phone,
      free_shipping_threshold: Number(s.free_shipping_threshold || 999),
      standard_shipping_fee: Number(s.standard_shipping_fee || 79),
      upi_merchant_vpa: s.upi_merchant_vpa,
      upi_merchant_name: s.upi_merchant_name,
      upi_qr_image_url:
        s.upi_qr_image_url || '/assets/aistudio/Screenshot_2026-12-03-20-05-25-419_com.phonepe.app-edit_d3e23532.jpg',
      allow_customer_reels: s.allow_customer_reels !== 'false',
    },
  });
});

apiRouter.post('/search-history', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
  if (query.length < 2) {
    res.json({ ok: true });
    return;
  }
  db.prepare('DELETE FROM search_history WHERE customer_id = ? AND LOWER(query) = LOWER(?)').run(
    req.auth!.sub,
    query
  );
  db.prepare('INSERT INTO search_history (customer_id, query, searched_at) VALUES (?, ?, ?)').run(
    req.auth!.sub,
    query,
    new Date().toISOString()
  );
  const rows = db
    .prepare('SELECT query FROM search_history WHERE customer_id = ? ORDER BY id DESC LIMIT 8')
    .all(req.auth!.sub) as { query: string }[];
  res.json({ search_history: rows.map((r) => r.query) });
});

apiRouter.delete('/search-history', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  db.prepare('DELETE FROM search_history WHERE customer_id = ?').run(req.auth!.sub);
  res.json({ search_history: [] });
});

apiRouter.get('/products/:slugOrId', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  const param = req.params.slugOrId;
  const isNumeric = /^\d+$/.test(param);
  const customerId = req.auth?.role === 'customer' ? req.auth.sub : null;
  const row = db
    .prepare(`
      SELECT p.*, c.name as category_name, c.slug as category_slug,
        COALESCE((SELECT AVG(rating) FROM reviews r WHERE r.product_id = p.id), 0) as avg_rating,
        (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id) as review_count,
        ${customerId ? 'EXISTS(SELECT 1 FROM product_likes pl WHERE pl.product_id = p.id AND pl.customer_id = ?) as liked_by_me' : '0 as liked_by_me'}
      FROM products p
      JOIN categories c ON p.category_id = c.id
      WHERE p.is_active = 1 AND ${isNumeric ? 'p.id = ?' : 'p.slug = ?'}
    `)
    .get(...(customerId ? [customerId, isNumeric ? Number(param) : param] : [isNumeric ? Number(param) : param])) as
    | Record<string, unknown>
    | undefined;

  if (!row) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const product = mapProductRow(row);
  db.prepare('UPDATE products SET views_count = views_count + 1 WHERE id = ?').run(product.id);

  if (customerId) {
    db.prepare(`
      INSERT INTO recently_viewed (customer_id, product_id, viewed_at)
      VALUES (?, ?, ?)
      ON CONFLICT(customer_id, product_id) DO UPDATE SET viewed_at = excluded.viewed_at
    `).run(customerId, product.id, new Date().toISOString());
  }

  const reviews = db
    .prepare('SELECT id, customer_name, rating, comment, created_at FROM reviews WHERE product_id = ? ORDER BY id DESC')
    .all(product.id);

  const similarRows = db
    .prepare(`
      SELECT p.*, c.name as category_name, c.slug as category_slug,
        COALESCE((SELECT AVG(rating) FROM reviews r WHERE r.product_id = p.id), 0) as avg_rating,
        (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id) as review_count,
        ${customerId ? 'EXISTS(SELECT 1 FROM product_likes pl WHERE pl.product_id = p.id AND pl.customer_id = ?) as liked_by_me' : '0 as liked_by_me'}
      FROM products p
      JOIN categories c ON p.category_id = c.id
      WHERE p.is_active = 1 AND p.id != ? AND (p.category_id = ? OR p.is_featured = 1)
      ORDER BY CASE WHEN p.category_id = ? THEN 0 ELSE 1 END, p.is_best_seller DESC, p.id DESC
      LIMIT 4
    `)
    .all(...(customerId ? [customerId, product.id, product.category_id, product.category_id] : [product.id, product.category_id, product.category_id])) as Record<string, unknown>[];

  res.json({ product, reviews, similar: similarRows.map(mapProductRow) });
});

apiRouter.post('/products/:id/like', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const productId = Number(req.params.id);
  const customerId = req.auth!.sub;
  const prod = db.prepare('SELECT id FROM products WHERE id = ? AND is_active = 1').get(productId);
  if (!prod) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const existing = db
    .prepare('SELECT id FROM product_likes WHERE product_id = ? AND customer_id = ?')
    .get(productId, customerId) as { id: number } | undefined;

  let liked = false;
  db.transaction(() => {
    if (existing) {
      db.prepare('DELETE FROM product_likes WHERE id = ?').run(existing.id);
      db.prepare('UPDATE products SET likes_count = MAX(0, likes_count - 1) WHERE id = ?').run(productId);
      liked = false;
    } else {
      db.prepare('INSERT INTO product_likes (product_id, customer_id, created_at) VALUES (?, ?, ?)').run(
        productId,
        customerId,
        new Date().toISOString()
      );
      db.prepare('UPDATE products SET likes_count = likes_count + 1 WHERE id = ?').run(productId);
      liked = true;
    }
  })();

  const updated = db.prepare('SELECT likes_count FROM products WHERE id = ?').get(productId) as { likes_count: number };
  res.json({ liked, likes_count: updated.likes_count });
});

apiRouter.get('/customer/likes', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const customerId = req.auth!.sub;
  const rows = db
    .prepare(`
      SELECT p.*, c.name as category_name, c.slug as category_slug,
        COALESCE((SELECT AVG(rating) FROM reviews r WHERE r.product_id = p.id), 0) as avg_rating,
        (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id) as review_count,
        1 as liked_by_me
      FROM product_likes pl
      JOIN products p ON pl.product_id = p.id
      JOIN categories c ON p.category_id = c.id
      WHERE pl.customer_id = ? AND p.is_active = 1
      ORDER BY pl.id DESC
    `)
    .all(customerId) as Record<string, unknown>[];

  res.json({ products: rows.map(mapProductRow) });
});

// ============================================================================
// Customer Authentication, Profile & Wallet
// ============================================================================

apiRouter.post('/auth/register', (req: Request, res: Response) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = req.body?.email ? normalizeEmail(req.body.email) : null;
  const mobile = req.body?.mobile ? normalizeMobile(req.body.mobile) : null;
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (name.length < 2) {
    res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
    return;
  }
  if (!email && !mobile) {
    res.status(400).json({ error: 'Please provide a valid Gmail address or mobile number.' });
    return;
  }
  if (req.body?.email && !email) {
    res.status(400).json({ error: 'Please enter a valid Gmail or email address.' });
    return;
  }
  if (req.body?.mobile && !mobile) {
    res.status(400).json({ error: 'Please enter a valid mobile number (10 to 15 digits).' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    return;
  }

  if (email && db.prepare('SELECT id FROM customers WHERE email = ?').get(email)) {
    res.status(409).json({ error: 'An account with this Gmail address is already registered.' });
    return;
  }
  if (mobile && db.prepare('SELECT id FROM customers WHERE mobile = ?').get(mobile)) {
    res.status(409).json({ error: 'This mobile number is already registered to another customer account.' });
    return;
  }

  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);

  try {
    const customerId = db.transaction(() => {
      const info = db
        .prepare(`
          INSERT INTO customers (
            name, email, mobile, password_hash, membership_tier, membership_discount_pct,
            membership_active, reward_points, wallet_balance, delivery_approved, created_at
          ) VALUES (?, ?, ?, ?, 'Standard', 0, 0, 25, 0, 0, ?)
        `)
        .run(name, email, mobile, passwordHash, now);
      const id = Number(info.lastInsertRowid);
      const customerCode = `CUST-${String(id).padStart(5, '0')}`;
      db.prepare('UPDATE customers SET customer_code = ? WHERE id = ?').run(customerCode, id);
      createNotification(
        id,
        'Welcome to NIMO FASHION',
        `Your account (${customerCode}) is ready. Activate a Membership Card (starting ₹151 online + admin verification) to unlock instant discounts.`
      );

      const welcomeRule = db
        .prepare("SELECT * FROM auto_coupon_rules WHERE trigger_event = 'welcome_register' AND is_enabled = 1")
        .get() as Record<string, unknown> | undefined;
      if (welcomeRule) {
        issueAutoCouponForCustomer(welcomeRule, id, now);
      }

      return id;
    })();

    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId) as Record<string, unknown>;
    const token = signToken({ sub: customerId, role: 'customer', email });

    res.status(201).json({ token, role: 'customer', user: sanitizeCustomer(customer) });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '';
    if (message.includes('customers.email')) {
      res.status(409).json({ error: 'An account with this Gmail address is already registered.' });
      return;
    }
    if (message.includes('customers.mobile')) {
      res.status(409).json({ error: 'This mobile number is already registered to another customer account.' });
      return;
    }
    res.status(500).json({ error: 'Unable to complete registration.' });
  }
});

apiRouter.post('/auth/login', (req: Request, res: Response) => {
  const identifierRaw = typeof req.body?.identifier === 'string' ? req.body.identifier.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!identifierRaw || !password) {
    res.status(400).json({ error: 'Enter your Gmail or mobile number and password.' });
    return;
  }

  const email = normalizeEmail(identifierRaw);
  const mobile = !email ? normalizeMobile(identifierRaw) : null;
  if (!email && !mobile) {
    res.status(400).json({ error: 'Enter a valid Gmail address or mobile number.' });
    return;
  }

  const customer = db
    .prepare(email ? 'SELECT * FROM customers WHERE email = ?' : 'SELECT * FROM customers WHERE mobile = ?')
    .get(email || mobile) as Record<string, unknown> | undefined;

  if (!customer || !verifyPassword(password, String(customer.password_hash))) {
    res.status(401).json({ error: 'Invalid credentials. Please check your Gmail/mobile and password.' });
    return;
  }
  if (customer.is_blocked) {
    res.status(403).json({ error: 'This customer account is currently suspended.' });
    return;
  }

  const customerId = Number(customer.id);
  const token = signToken({
    sub: customerId,
    role: 'customer',
    email: customer.email ? String(customer.email) : null,
  });

  res.json({ token, role: 'customer', user: sanitizeCustomer(customer) });
});

apiRouter.get('/auth/me', requireRole('customer', 'admin', 'delivery'), (req: AuthenticatedRequest, res: Response) => {
  const auth = req.auth!;
  if (auth.role === 'customer') {
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(auth.sub) as Record<string, unknown> | undefined;
    if (!customer) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    res.json({ role: 'customer', user: sanitizeCustomer(customer) });
    return;
  }
  if (auth.role === 'admin') {
    res.json({
      role: 'admin',
      user: {
        id: auth.sub,
        name: 'Store Administrator',
        email: auth.email || process.env.ADMIN_EMAIL || 'admin@nimofashion.com',
      },
    });
    return;
  }
  const boy = db
    .prepare('SELECT id, name, email, mobile, vehicle_info, is_active, created_at FROM delivery_boys WHERE id = ?')
    .get(auth.sub) as Record<string, unknown> | undefined;
  if (!boy) {
    res.status(404).json({ error: 'Delivery partner not found.' });
    return;
  }
  res.json({ role: 'delivery', user: { ...boy, is_active: Boolean(boy.is_active) } });
});

apiRouter.put('/customer/profile', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const customerId = req.auth!.sub;
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = req.body?.email ? normalizeEmail(req.body.email) : null;
  const mobile = req.body?.mobile ? normalizeMobile(req.body.mobile) : null;

  if (name.length < 2) {
    res.status(400).json({ error: 'Name must be at least 2 characters.' });
    return;
  }
  if (!email && !mobile) {
    res.status(400).json({ error: 'At least one contact method (Gmail or mobile) is required.' });
    return;
  }
  if (email && db.prepare('SELECT id FROM customers WHERE email = ? AND id != ?').get(email, customerId)) {
    res.status(409).json({ error: 'This Gmail address is already linked to another account.' });
    return;
  }
  if (mobile && db.prepare('SELECT id FROM customers WHERE mobile = ? AND id != ?').get(mobile, customerId)) {
    res.status(409).json({ error: 'This mobile number is already linked to another account.' });
    return;
  }

  db.prepare('UPDATE customers SET name = ?, email = ?, mobile = ? WHERE id = ?').run(name, email, mobile, customerId);
  const updated = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId) as Record<string, unknown>;
  res.json({ user: sanitizeCustomer(updated) });
});

apiRouter.post('/customer/change-password', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const customerId = req.auth!.sub;
  const currentPassword = typeof req.body?.current_password === 'string' ? req.body.current_password : '';
  const newPassword = typeof req.body?.new_password === 'string' ? req.body.new_password : '';

  if (!currentPassword) {
    res.status(400).json({ error: 'Please enter your current password.' });
    return;
  }
  if (newPassword.length < 6 || newPassword.length > 128) {
    res.status(400).json({ error: 'New password must be between 6 and 128 characters.' });
    return;
  }
  if (newPassword === currentPassword) {
    res.status(400).json({ error: 'New password must be different from your current password.' });
    return;
  }

  const customer = db
    .prepare('SELECT id, password_hash FROM customers WHERE id = ?')
    .get(customerId) as { id: number; password_hash: string } | undefined;

  if (!customer) {
    res.status(404).json({ error: 'Customer account not found.' });
    return;
  }

  if (!verifyPassword(currentPassword, String(customer.password_hash))) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }

  const nextHash = hashPassword(newPassword);
  db.prepare('UPDATE customers SET password_hash = ? WHERE id = ?').run(nextHash, customerId);
  createNotification(
    customerId,
    'Password Updated',
    'Your NIMO FASHION account password was changed successfully.'
  );
  res.json({ ok: true });
});

apiRouter.get('/wallet', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const customerId = req.auth!.sub;
  const cust = db.prepare('SELECT wallet_balance FROM customers WHERE id = ?').get(customerId) as {
    wallet_balance: number;
  };
  const transactions = db
    .prepare('SELECT * FROM wallet_transactions WHERE customer_id = ? ORDER BY id DESC LIMIT 30')
    .all(customerId);
  res.json({
    wallet_balance: Number(Number(cust?.wallet_balance || 0).toFixed(2)),
    transactions,
  });
});

apiRouter.post('/wallet/topup', requireRole('customer'), (_req: AuthenticatedRequest, res: Response) => {
  res.status(403).json({
    error:
      'Fake or manual wallet balance additions are not allowed. Earn wallet balance only via Lucky Wheel Win Money, reward coupons, or order refunds.',
  });
});

apiRouter.post('/wallet/redeem-coupon', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const customerId = req.auth!.sub;
  const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
  if (!code) {
    res.status(400).json({ error: 'Enter a reward coupon code to claim into your wallet.' });
    return;
  }

  const coupon = db
    .prepare('SELECT * FROM coupons WHERE UPPER(code) = ? AND is_active = 1')
    .get(code) as Record<string, unknown> | undefined;

  if (!coupon) {
    res.status(404).json({ error: 'Reward coupon code not found or inactive.' });
    return;
  }
  if (String(coupon.discount_type) !== 'wallet_cash') {
    res.status(400).json({ error: 'This is a checkout discount coupon. Apply it at checkout when ordering.' });
    return;
  }
  if (coupon.expires_at && new Date(String(coupon.expires_at)).getTime() < Date.now()) {
    res.status(400).json({ error: 'This reward coupon has expired.' });
    return;
  }
  if (coupon.owner_customer_id != null && Number(coupon.owner_customer_id) !== customerId) {
    res.status(403).json({ error: 'This reward coupon belongs to another customer account.' });
    return;
  }

  const amount = Number(coupon.discount_value || 0);
  if (amount <= 0) {
    res.status(400).json({ error: 'Invalid wallet reward amount.' });
    return;
  }

  try {
    db.transaction(() => {
      if (coupon.is_one_time_per_user) {
        const usedByMe = db
          .prepare('SELECT id FROM coupon_redemptions WHERE coupon_id = ? AND customer_id = ?')
          .get(Number(coupon.id), customerId);
        if (usedByMe) throw new Error('You have already claimed this reward coupon into your wallet.');
      }
      if (coupon.is_single_global_use) {
        const usedAny = db.prepare('SELECT id FROM coupon_redemptions WHERE coupon_id = ?').get(Number(coupon.id));
        if (usedAny) throw new Error('This single-use reward coupon has already been redeemed.');
      }

      const now = new Date().toISOString();
      db.prepare(
        'INSERT INTO coupon_redemptions (coupon_id, customer_id, order_id, redeemed_at) VALUES (?, ?, NULL, ?)'
      ).run(Number(coupon.id), customerId, now);

      db.prepare('UPDATE customers SET wallet_balance = wallet_balance + ? WHERE id = ?').run(amount, customerId);
      db.prepare(
        'INSERT INTO wallet_transactions (customer_id, type, amount, description, reference_id, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(customerId, 'credit', amount, `Coupon Win Money (${String(coupon.code)})`, String(coupon.code), now);

      createNotification(
        customerId,
        `Wallet Win Credited: ${formatInr(amount)}`,
        `Reward coupon ${String(coupon.code)} added ${formatInr(amount)} to your NIMO Wallet.`
      );
    })();
  } catch (err: unknown) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to redeem reward coupon.' });
    return;
  }

  const cust = db.prepare('SELECT wallet_balance FROM customers WHERE id = ?').get(customerId) as {
    wallet_balance: number;
  };
  const transactions = db
    .prepare('SELECT * FROM wallet_transactions WHERE customer_id = ? ORDER BY id DESC LIMIT 30')
    .all(customerId);

  res.json({
    credited: amount,
    wallet_balance: Number(cust.wallet_balance.toFixed(2)),
    transactions,
  });
});

// ============================================================================
// Customer Delivery Boy Application Routes
// ============================================================================

apiRouter.get('/customer/delivery-application', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const customerId = req.auth!.sub;
  const cust = db
    .prepare('SELECT id, customer_code, delivery_approved, delivery_boy_code, delivery_boy_id FROM customers WHERE id = ?')
    .get(customerId) as Record<string, unknown>;
  const application = db
    .prepare('SELECT * FROM delivery_applications WHERE customer_id = ?')
    .get(customerId) as Record<string, unknown> | undefined;

  res.json({
    customer_code: cust?.customer_code ? String(cust.customer_code) : `CUST-${String(customerId).padStart(5, '0')}`,
    delivery_approved: Boolean(cust?.delivery_approved),
    delivery_boy_code: cust?.delivery_boy_code ? String(cust.delivery_boy_code) : null,
    delivery_boy_id: cust?.delivery_boy_id != null ? Number(cust.delivery_boy_id) : null,
    application: application || null,
  });
});

apiRouter.post('/customer/delivery-application', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const customerId = req.auth!.sub;
  if (req.body?.delivery_boy_code !== undefined || req.body?.delivery_boy_id !== undefined) {
    res.status(400).json({
      error: 'Delivery Boy IDs cannot be manually entered. They are automatically generated only after Admin approval.',
    });
    return;
  }

  const cust = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId) as Record<string, unknown> | undefined;
  if (!cust) {
    res.status(404).json({ error: 'Customer account not found.' });
    return;
  }
  if (cust.delivery_approved || cust.delivery_boy_code) {
    res.status(409).json({ error: 'Your Delivery Boy partner status is already approved.' });
    return;
  }

  const fullName = typeof req.body?.full_name === 'string' && req.body.full_name.trim()
    ? req.body.full_name.trim()
    : String(cust.name);
  const mobile = normalizeMobile(req.body?.mobile || cust.mobile || '') || '';
  const email = req.body?.email
    ? normalizeEmail(req.body.email) || ''
    : cust.email
    ? String(cust.email)
    : '';
  const city = typeof req.body?.city === 'string' ? req.body.city.trim() : '';
  const vehicleType = typeof req.body?.vehicle_type === 'string' && req.body.vehicle_type.trim()
    ? req.body.vehicle_type.trim()
    : 'Bike';
  const vehicleInfo = typeof req.body?.vehicle_info === 'string' ? req.body.vehicle_info.trim() : '';
  const licenseNumber = typeof req.body?.license_number === 'string' ? req.body.license_number.trim() : '';
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';

  if (fullName.length < 2 || !mobile || city.length < 2 || vehicleInfo.length < 2) {
    res.status(400).json({ error: 'Full name, valid mobile number, city, and vehicle details are required.' });
    return;
  }

  const existing = db
    .prepare('SELECT * FROM delivery_applications WHERE customer_id = ?')
    .get(customerId) as Record<string, unknown> | undefined;

  if (existing?.status === 'PENDING') {
    res.status(409).json({ error: 'You already have a PENDING Delivery Boy application under Admin review.' });
    return;
  }
  if (existing?.status === 'APPROVED') {
    res.status(409).json({ error: 'Your Delivery Boy application is already APPROVED.' });
    return;
  }

  const now = new Date().toISOString();
  if (existing) {
    db.prepare(`
      UPDATE delivery_applications
      SET full_name = ?, mobile = ?, email = ?, city = ?, vehicle_type = ?, vehicle_info = ?,
          license_number = ?, notes = ?, status = 'PENDING', rejection_reason = '',
          delivery_boy_code = NULL, reviewed_by = '', reviewed_at = NULL, updated_at = ?
      WHERE id = ?
    `).run(fullName, mobile, email, city, vehicleType, vehicleInfo, licenseNumber, notes, now, Number(existing.id));
  } else {
    db.prepare(`
      INSERT INTO delivery_applications (
        customer_id, full_name, mobile, email, city, vehicle_type, vehicle_info,
        license_number, notes, status, delivery_boy_code, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', NULL, ?, ?)
    `).run(customerId, fullName, mobile, email, city, vehicleType, vehicleInfo, licenseNumber, notes, now, now);
  }

  createNotification(
    customerId,
    'Delivery Boy Application Submitted',
    'Your application status is PENDING. A unique Delivery Boy ID will be automatically generated once Admin approves your request.'
  );

  const saved = db.prepare('SELECT * FROM delivery_applications WHERE customer_id = ?').get(customerId);
  res.status(201).json({ application: saved });
});

// ============================================================================
// Cart, Wishlist, Addresses, Notifications
// ============================================================================

apiRouter.get('/cart', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const items = db
    .prepare(`
      SELECT ci.id, ci.product_id, ci.size, ci.color, ci.quantity,
        p.name, p.slug, p.brand, p.price, p.compare_at_price, p.image_url, p.stock
      FROM cart_items ci
      JOIN products p ON ci.product_id = p.id
      WHERE ci.customer_id = ? AND p.is_active = 1
      ORDER BY ci.id DESC
    `)
    .all(req.auth!.sub);
  res.json({ items });
});

apiRouter.post('/cart', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const customerId = req.auth!.sub;
  const incomingItems = Array.isArray(req.body?.items)
    ? req.body.items
    : [
        {
          product_id: req.body?.product_id,
          size: req.body?.size,
          color: req.body?.color,
          quantity: req.body?.quantity ?? 1,
        },
      ];

  const upsert = db.prepare(`
    INSERT INTO cart_items (customer_id, product_id, size, color, quantity)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(customer_id, product_id, size, color)
    DO UPDATE SET quantity = MIN(excluded.quantity + cart_items.quantity, ?)
  `);

  for (const entry of incomingItems) {
    const productId = Number(entry.product_id);
    const size = typeof entry.size === 'string' && entry.size.trim() ? entry.size.trim() : 'M';
    const color = typeof entry.color === 'string' && entry.color.trim() ? entry.color.trim() : 'Default';
    const qty = Math.max(1, Math.min(20, Number(entry.quantity) || 1));

    const prod = db.prepare('SELECT id, stock, is_active FROM products WHERE id = ?').get(productId) as
      | { id: number; stock: number; is_active: number }
      | undefined;
    if (!prod || !prod.is_active || prod.stock <= 0) continue;
    upsert.run(customerId, productId, size, color, Math.min(qty, prod.stock), prod.stock);
  }

  const items = db
    .prepare(`
      SELECT ci.id, ci.product_id, ci.size, ci.color, ci.quantity,
        p.name, p.slug, p.brand, p.price, p.compare_at_price, p.image_url, p.stock
      FROM cart_items ci
      JOIN products p ON ci.product_id = p.id
      WHERE ci.customer_id = ? AND p.is_active = 1
      ORDER BY ci.id DESC
    `)
    .all(customerId);
  res.json({ items });
});

apiRouter.patch('/cart/:id', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const itemId = Number(req.params.id);
  const qty = Number(req.body?.quantity);
  if (!Number.isInteger(qty) || qty < 1) {
    db.prepare('DELETE FROM cart_items WHERE id = ? AND customer_id = ?').run(itemId, req.auth!.sub);
    res.json({ removed: true });
    return;
  }

  const existing = db
    .prepare(`
      SELECT ci.id, p.stock FROM cart_items ci
      JOIN products p ON ci.product_id = p.id
      WHERE ci.id = ? AND ci.customer_id = ?
    `)
    .get(itemId, req.auth!.sub) as { id: number; stock: number } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Cart item not found.' });
    return;
  }
  const clamped = Math.min(qty, Math.max(1, existing.stock));
  db.prepare('UPDATE cart_items SET quantity = ? WHERE id = ?').run(clamped, itemId);
  res.json({ id: itemId, quantity: clamped });
});

apiRouter.delete('/cart/:id', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  db.prepare('DELETE FROM cart_items WHERE id = ? AND customer_id = ?').run(Number(req.params.id), req.auth!.sub);
  res.json({ ok: true });
});

apiRouter.get('/wishlist', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const customerId = req.auth!.sub;
  const rows = db
    .prepare(`
      SELECT p.*, c.name as category_name, c.slug as category_slug,
        COALESCE((SELECT AVG(rating) FROM reviews r WHERE r.product_id = p.id), 0) as avg_rating,
        (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id) as review_count,
        EXISTS(SELECT 1 FROM product_likes pl WHERE pl.product_id = p.id AND pl.customer_id = ?) as liked_by_me
      FROM wishlist_items wi
      JOIN products p ON wi.product_id = p.id
      JOIN categories c ON p.category_id = c.id
      WHERE wi.customer_id = ? AND p.is_active = 1
      ORDER BY wi.id DESC
    `)
    .all(customerId, customerId) as Record<string, unknown>[];

  res.json({ products: rows.map(mapProductRow) });
});

apiRouter.post('/wishlist/toggle', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const customerId = req.auth!.sub;
  const productId = Number(req.body?.product_id);
  const existing = db
    .prepare('SELECT id FROM wishlist_items WHERE customer_id = ? AND product_id = ?')
    .get(customerId, productId) as { id: number } | undefined;

  if (existing) {
    db.prepare('DELETE FROM wishlist_items WHERE id = ?').run(existing.id);
    res.json({ wishlisted: false });
  } else {
    db.prepare('INSERT OR IGNORE INTO wishlist_items (customer_id, product_id, created_at) VALUES (?, ?, ?)').run(
      customerId,
      productId,
      new Date().toISOString()
    );
    res.json({ wishlisted: true });
  }
});

apiRouter.get('/addresses', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const addresses = db
    .prepare('SELECT * FROM addresses WHERE customer_id = ? ORDER BY is_default DESC, id DESC')
    .all(req.auth!.sub) as Record<string, unknown>[];
  res.json({ addresses: addresses.map((a) => ({ ...a, is_default: Boolean(a.is_default) })) });
});

apiRouter.post('/addresses', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const customerId = req.auth!.sub;
  const label = typeof req.body?.label === 'string' && req.body.label.trim() ? req.body.label.trim() : 'Home';
  const fullName = typeof req.body?.full_name === 'string' ? req.body.full_name.trim() : '';
  const mobile = normalizeMobile(req.body?.mobile || '');
  const line1 = typeof req.body?.line1 === 'string' ? req.body.line1.trim() : '';
  const line2 = typeof req.body?.line2 === 'string' ? req.body.line2.trim() : '';
  const city = typeof req.body?.city === 'string' ? req.body.city.trim() : '';
  const state = typeof req.body?.state === 'string' ? req.body.state.trim() : '';
  const postalCode = typeof req.body?.postal_code === 'string' ? req.body.postal_code.trim() : '';
  const isDefault = Boolean(req.body?.is_default);

  if (!fullName || !mobile || !line1 || !city || !state || !postalCode) {
    res.status(400).json({ error: 'All required delivery address fields must be completed.' });
    return;
  }

  const id = db.transaction(() => {
    const countRow = db.prepare('SELECT COUNT(*) as c FROM addresses WHERE customer_id = ?').get(customerId) as {
      c: number;
    };
    const makeDefault = isDefault || countRow.c === 0;
    if (makeDefault) {
      db.prepare('UPDATE addresses SET is_default = 0 WHERE customer_id = ?').run(customerId);
    }
    const info = db
      .prepare(`
        INSERT INTO addresses (customer_id, label, full_name, mobile, line1, line2, city, state, postal_code, is_default, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(customerId, label, fullName, mobile, line1, line2, city, state, postalCode, makeDefault ? 1 : 0, new Date().toISOString());
    return Number(info.lastInsertRowid);
  })();

  const created = db.prepare('SELECT * FROM addresses WHERE id = ?').get(id) as Record<string, unknown>;
  res.status(201).json({ address: { ...created, is_default: Boolean(created.is_default) } });
});

apiRouter.delete('/addresses/:id', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  db.prepare('DELETE FROM addresses WHERE id = ? AND customer_id = ?').run(Number(req.params.id), req.auth!.sub);
  res.json({ ok: true });
});

apiRouter.get('/notifications', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const notifications = db
    .prepare('SELECT * FROM notifications WHERE customer_id = ? ORDER BY id DESC LIMIT 30')
    .all(req.auth!.sub) as Record<string, unknown>[];
  res.json({ notifications: notifications.map((n) => ({ ...n, is_read: Boolean(n.is_read) })) });
});

apiRouter.post('/notifications/read-all', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE customer_id = ?').run(req.auth!.sub);
  res.json({ ok: true });
});

// ============================================================================
// Coupons, Lucky Wheel & Reels
// ============================================================================

function evaluateCouponForCustomer(codeRaw: string, customerId: number, subtotal: number) {
  const code = codeRaw.trim().toUpperCase();
  if (!code) return { error: 'Enter a coupon code.' };

  const coupon = db
    .prepare('SELECT * FROM coupons WHERE UPPER(code) = ? AND is_active = 1')
    .get(code) as Record<string, unknown> | undefined;

  if (!coupon) return { error: 'Coupon code not found or no longer active.' };
  if (String(coupon.discount_type) === 'wallet_cash') {
    return { error: 'This is a Wallet Win Money coupon. Claim it in Account → Wallet to add funds!' };
  }
  if (coupon.expires_at && new Date(String(coupon.expires_at)).getTime() < Date.now()) {
    return { error: 'This coupon has expired.' };
  }
  if (coupon.owner_customer_id != null && Number(coupon.owner_customer_id) !== customerId) {
    return { error: 'This coupon belongs to a different account.' };
  }
  if (subtotal < Number(coupon.min_order_amount || 0)) {
    return { error: `Minimum order of ${formatInr(Number(coupon.min_order_amount))} required for ${code}.` };
  }
  if (coupon.is_one_time_per_user) {
    const used = db
      .prepare('SELECT id FROM coupon_redemptions WHERE coupon_id = ? AND customer_id = ?')
      .get(Number(coupon.id), customerId);
    if (used) return { error: 'This one-time coupon has already been redeemed on your account.' };
  }
  if (coupon.is_single_global_use) {
    const usedAny = db.prepare('SELECT id FROM coupon_redemptions WHERE coupon_id = ?').get(Number(coupon.id));
    if (usedAny) return { error: 'This single-use coupon has already been redeemed.' };
  }

  let discount = 0;
  if (coupon.discount_type === 'percent') {
    discount = (subtotal * Number(coupon.discount_value)) / 100;
    if (coupon.max_discount != null) discount = Math.min(discount, Number(coupon.max_discount));
  } else {
    discount = Math.min(subtotal, Number(coupon.discount_value));
  }

  return {
    coupon: {
      id: Number(coupon.id),
      code: String(coupon.code),
      title: String(coupon.title),
      discount_type: String(coupon.discount_type),
      discount_value: Number(coupon.discount_value),
      discount_amount: Number(discount.toFixed(2)),
    },
  };
}

apiRouter.get('/customer/coupons', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const customerId = req.auth!.sub;
  const coupons = db
    .prepare(`
      SELECT c.*,
        EXISTS(SELECT 1 FROM coupon_redemptions cr WHERE cr.coupon_id = c.id AND cr.customer_id = ?) as redeemed_by_me
      FROM coupons c
      WHERE c.is_active = 1 AND (c.owner_customer_id IS NULL OR c.owner_customer_id = ?)
      ORDER BY c.id DESC
    `)
    .all(customerId, customerId) as Record<string, unknown>[];

  res.json({
    coupons: coupons.map((c) => ({
      ...c,
      redeemed_by_me: Boolean(c.redeemed_by_me),
      is_one_time_per_user: Boolean(c.is_one_time_per_user),
      is_single_global_use: Boolean(c.is_single_global_use),
    })),
  });
});

apiRouter.post('/coupons/validate', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const code = typeof req.body?.code === 'string' ? req.body.code : '';
  const subtotal = Number(req.body?.subtotal || 0);
  const result = evaluateCouponForCustomer(code, req.auth!.sub, subtotal);
  if ('error' in result) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json(result);
});

apiRouter.get('/lucky-wheel/status', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const customerId = req.auth!.sub;
  const segments = db
    .prepare('SELECT label FROM lucky_wheel_segments WHERE is_active = 1 ORDER BY id ASC')
    .all() as { label: string }[];
  const spins = db
    .prepare('SELECT * FROM lucky_wheel_spins WHERE customer_id = ? ORDER BY id DESC LIMIT 10')
    .all(customerId) as Record<string, unknown>[];
  const lastSpin = spins[0];
  const canSpin =
    !lastSpin || Date.now() - new Date(String(lastSpin.spun_at)).getTime() >= 24 * 60 * 60 * 1000;

  res.json({
    can_spin: canSpin,
    segments: segments.map((s) => s.label),
    history: spins,
  });
});

apiRouter.post('/lucky-wheel/spin', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const customerId = req.auth!.sub;
  const lastSpin = db
    .prepare('SELECT spun_at FROM lucky_wheel_spins WHERE customer_id = ? ORDER BY id DESC LIMIT 1')
    .get(customerId) as { spun_at: string } | undefined;

  if (lastSpin && Date.now() - new Date(lastSpin.spun_at).getTime() < 24 * 60 * 60 * 1000) {
    res.status(429).json({ error: 'You have already used your daily Lucky Wheel spin. Come back in 24 hours.' });
    return;
  }

  const activeSegments = db
    .prepare('SELECT * FROM lucky_wheel_segments WHERE is_active = 1 ORDER BY id ASC')
    .all() as {
    id: number;
    label: string;
    discount_type: 'percent' | 'flat' | 'wallet_cash';
    discount_value: number;
    min_order_amount: number;
    max_discount: number;
    weight: number;
  }[];

  if (activeSegments.length === 0) {
    res.status(400).json({ error: 'Lucky Wheel is currently paused.' });
    return;
  }

  const totalWeight = activeSegments.reduce((sum, s) => sum + Math.max(1, s.weight), 0);
  let r = crypto.randomInt(0, totalWeight);
  let chosenIndex = 0;
  for (let i = 0; i < activeSegments.length; i++) {
    r -= Math.max(1, activeSegments[i].weight);
    if (r < 0) {
      chosenIndex = i;
      break;
    }
  }
  const prize = activeSegments[chosenIndex];
  const now = new Date().toISOString();

  if (prize.discount_type === 'wallet_cash') {
    const cashAmount = Number(prize.discount_value || 0);
    const ref = `NIMO-WIN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    db.transaction(() => {
      db.prepare('UPDATE customers SET wallet_balance = wallet_balance + ? WHERE id = ?').run(cashAmount, customerId);
      db.prepare(
        'INSERT INTO wallet_transactions (customer_id, type, amount, description, reference_id, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(customerId, 'credit', cashAmount, `Win Money: Lucky Wheel (${prize.label})`, ref, now);

      db.prepare('INSERT INTO lucky_wheel_spins (customer_id, prize_label, coupon_code, spun_at) VALUES (?, ?, ?, ?)').run(
        customerId,
        prize.label,
        ref,
        now
      );

      createNotification(
        customerId,
        `Lucky Wheel Win Money: ${formatInr(cashAmount)}`,
        `${formatInr(cashAmount)} Win Money has been credited straight to your NIMO Wallet!`
      );
    })();

    res.json({
      segment_index: chosenIndex,
      prize_label: prize.label,
      reward_type: 'wallet_cash',
      wallet_credit: cashAmount,
      coupon_code: null,
      min_order_amount: 0,
      expires_at: null,
    });
    return;
  }

  const couponCode = `NIMO-LW-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  db.transaction(() => {
    db.prepare(`
      INSERT INTO coupons (
        code, title, discount_type, discount_value, min_order_amount, max_discount,
        is_one_time_per_user, is_single_global_use, owner_customer_id, source, is_active, expires_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, 'lucky_wheel', 1, ?, ?)
    `).run(
      couponCode,
      `Lucky Wheel Reward: ${prize.label}`,
      prize.discount_type,
      prize.discount_value,
      prize.min_order_amount,
      prize.max_discount,
      customerId,
      expiresAt,
      now
    );

    db.prepare('INSERT INTO lucky_wheel_spins (customer_id, prize_label, coupon_code, spun_at) VALUES (?, ?, ?, ?)').run(
      customerId,
      prize.label,
      couponCode,
      now
    );

    createNotification(
      customerId,
      `Lucky Wheel Win: ${prize.label}`,
      `Use one-time coupon ${couponCode} at checkout (min order ${formatInr(prize.min_order_amount)}).`
    );
  })();

  res.json({
    segment_index: chosenIndex,
    prize_label: prize.label,
    reward_type: 'coupon',
    wallet_credit: 0,
    coupon_code: couponCode,
    min_order_amount: prize.min_order_amount,
    expires_at: expiresAt,
  });
});

apiRouter.post('/reels/:id/like', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const reelId = Number(req.params.id);
  const customerId = req.auth!.sub;
  const reel = db.prepare('SELECT id FROM reels WHERE id = ?').get(reelId);
  if (!reel) {
    res.status(404).json({ error: 'Reel not found.' });
    return;
  }

  const existing = db
    .prepare('SELECT id FROM reel_likes WHERE reel_id = ? AND customer_id = ?')
    .get(reelId, customerId) as { id: number } | undefined;

  let liked = false;
  db.transaction(() => {
    if (existing) {
      db.prepare('DELETE FROM reel_likes WHERE id = ?').run(existing.id);
      db.prepare('UPDATE reels SET likes_count = MAX(0, likes_count - 1) WHERE id = ?').run(reelId);
      liked = false;
    } else {
      db.prepare('INSERT INTO reel_likes (reel_id, customer_id) VALUES (?, ?)').run(reelId, customerId);
      db.prepare('UPDATE reels SET likes_count = likes_count + 1 WHERE id = ?').run(reelId);
      liked = true;
    }
  })();

  const updated = db.prepare('SELECT likes_count FROM reels WHERE id = ?').get(reelId) as { likes_count: number };
  res.json({ liked, likes_count: updated.likes_count });
});

apiRouter.post('/reels/:id/share', (req: Request, res: Response) => {
  const reelId = Number(req.params.id);
  db.prepare('UPDATE reels SET shares_count = shares_count + 1 WHERE id = ?').run(reelId);
  const updated = db.prepare('SELECT shares_count FROM reels WHERE id = ?').get(reelId) as
    | { shares_count: number }
    | undefined;
  res.json({ shares_count: updated?.shares_count ?? 0 });
});

apiRouter.get('/reels/my', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const rows = db
    .prepare(`
      SELECT r.*, p.name as product_name, p.slug as product_slug, p.image_url as product_image
      FROM reels r
      LEFT JOIN products p ON r.product_id = p.id
      WHERE r.customer_id = ?
      ORDER BY r.id DESC
    `)
    .all(req.auth!.sub) as Record<string, unknown>[];
  res.json({ reels: rows });
});

apiRouter.post(
  '/reels/upload',
  requireRole('customer', 'admin'),
  (req: AuthenticatedRequest, res: Response, next) => {
    uploadReelMedia.single('video')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
        return;
      }
      next();
    });
  },
  (req: AuthenticatedRequest, res: Response) => {
    const isAdmin = req.auth!.role === 'admin';
    const settings = getSiteSettingsMap();
    if (!isAdmin && settings.allow_customer_reels === 'false') {
      res.status(403).json({ error: 'Customer reel uploads are currently paused by store admin.' });
      return;
    }

    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const caption = typeof req.body?.caption === 'string' ? req.body.caption.trim() : '';
    const productId = req.body?.product_id ? Number(req.body.product_id) : null;
    const file = req.file;

    if (!file) {
      res.status(400).json({ error: 'Please select a valid video or lookbook media file.' });
      return;
    }
    if (title.length < 3 || caption.length < 3) {
      fs.unlink(file.path, () => {});
      res.status(400).json({ error: 'Title and caption are required (at least 3 characters).' });
      return;
    }

    if (productId) {
      const prod = db.prepare('SELECT id FROM products WHERE id = ? AND is_active = 1').get(productId);
      if (!prod) {
        fs.unlink(file.path, () => {});
        res.status(400).json({ error: 'Selected linked product not found.' });
        return;
      }
    }

    const mediaUrl = `/uploads/reels/${path.basename(file.filename)}`;
    const mediaType = file.mimetype.startsWith('video/') ? 'video' : 'image';
    const status = isAdmin ? 'approved' : 'pending';
    const customerId = isAdmin ? null : req.auth!.sub;
    const now = new Date().toISOString();

    const info = db
      .prepare(`
        INSERT INTO reels (
          title, caption, media_url, media_type, product_id, customer_id, status,
          likes_count, shares_count, is_active, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 1, ?)
      `)
      .run(title, caption, mediaUrl, mediaType, productId, customerId, status, now);

    if (customerId) {
      createNotification(
        customerId,
        'Reel Uploaded for Review',
        `Your video "${title}" was received and is awaiting admin approval.`
      );
    }

    const created = db.prepare('SELECT * FROM reels WHERE id = ?').get(Number(info.lastInsertRowid));
    res.status(201).json({
      reel: created,
      message: isAdmin
        ? 'Reel published to storefront.'
        : 'Video uploaded! It will appear on the Reels feed once approved by Admin.',
    });
  }
);

// ============================================================================
// UPI Gateway, Membership Purchases & Server-Side Payment Verification
// ============================================================================

function buildUpiDeepLink(vpa: string, name: string, amount: number, txnId: string, note: string): string {
  const params = new URLSearchParams({
    pa: vpa,
    pn: name,
    tr: txnId,
    tn: note,
    am: amount.toFixed(2),
    cu: 'INR',
  });
  return `upi://pay?${params.toString()}`;
}

async function createRazorpayOrderIfConfigured(amountInr: number, receipt: string) {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) return null;

  const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const amountPaise = Math.round(amountInr * 100);
  const resp = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authHeader}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      receipt: receipt.slice(0, 40),
      payment_capture: 1,
    }),
  });
  if (!resp.ok) {
    throw new Error('Unable to initialize Razorpay gateway order.');
  }
  const data = (await resp.json()) as { id: string; amount: number; currency: string };
  return { keyId, orderId: data.id, amountPaise: data.amount };
}

function finalizeVerifiedTransaction(
  txn: Record<string, unknown>,
  verifiedBy: string,
  gatewayPaymentId: string,
  rawPayload: string
) {
  const now = new Date().toISOString();
  const txnId = String(txn.txn_id);
  const refType = String(txn.reference_type);
  const refId = Number(txn.reference_id);
  const customerId = Number(txn.customer_id);

  if (String(txn.status) === 'Paid') return;

  db.transaction(() => {
    db.prepare(`
      UPDATE payment_transactions
      SET status = 'Paid', gateway_payment_id = COALESCE(NULLIF(?, ''), gateway_payment_id),
          verified_by = ?, raw_gateway_payload = ?, updated_at = ?
      WHERE id = ? AND status != 'Paid'
    `).run(gatewayPaymentId, verifiedBy, rawPayload, now, Number(txn.id));

    if (refType === 'order') {
      db.prepare(`
        UPDATE orders
        SET payment_status = 'Paid', payment_reference = ?, payment_txn_id = ?,
            status = CASE WHEN status = 'Placed' THEN 'Confirmed' ELSE status END,
            tracking_note = 'UPI payment verified on server. Order confirmed for dispatch.',
            updated_at = ?
        WHERE id = ?
      `).run(gatewayPaymentId || txnId, txnId, now, refId);

      const ord = db.prepare('SELECT order_number FROM orders WHERE id = ?').get(refId) as { order_number: string };
      createNotification(
        customerId,
        `Payment Verified: ${ord.order_number}`,
        `UPI payment of ${formatInr(Number(txn.amount))} (TXN ${txnId}) verified successfully.`
      );
    } else if (refType === 'membership') {
      const mp = db.prepare('SELECT * FROM membership_purchases WHERE id = ?').get(refId) as Record<
        string,
        unknown
      >;
      if (mp) {
        db.prepare(
          "UPDATE membership_purchases SET payment_status = 'Paid', payment_txn_id = ?, updated_at = ? WHERE id = ?"
        ).run(txnId, now, refId);

        const expiresAt = new Date(
          Date.now() + Number(mp.validity_days || 365) * 24 * 60 * 60 * 1000
        ).toISOString();
        const cust = db
          .prepare('SELECT membership_card_number FROM customers WHERE id = ?')
          .get(customerId) as { membership_card_number: string | null };
        const cardNum = cust.membership_card_number || generateMembershipCardNumber(customerId);

        db.prepare(`
          UPDATE customers SET
            membership_tier = ?,
            membership_plan_id = ?,
            membership_card_number = ?,
            membership_discount_pct = ?,
            membership_active = 1,
            membership_expires_at = ?,
            membership_usage_limit = ?,
            membership_usage_count = 0
          WHERE id = ?
        `).run(
          String(mp.plan_name),
          Number(mp.plan_id),
          cardNum,
          Number(mp.discount_pct),
          expiresAt,
          Number(mp.max_uses),
          customerId
        );

        createNotification(
          customerId,
          `Membership Activated: ${String(mp.plan_name)}`,
          `Your ${String(mp.plan_name)} Card (${cardNum}) is active with ${Number(mp.discount_pct)}% automatic discount.`
        );
      }
    }
  })();
}

function markTransactionFailed(txn: Record<string, unknown>, reason: string, actor: string) {
  const now = new Date().toISOString();
  const refType = String(txn.reference_type);
  const refId = Number(txn.reference_id);
  const customerId = Number(txn.customer_id);
  if (String(txn.status) === 'Paid') return;

  db.transaction(() => {
    db.prepare(`
      UPDATE payment_transactions
      SET status = 'Failed', failure_reason = ?, verified_by = ?, updated_at = ?
      WHERE id = ? AND status != 'Paid'
    `).run(reason, actor, now, Number(txn.id));

    if (refType === 'order') {
      db.prepare("UPDATE orders SET payment_status = 'Failed', updated_at = ? WHERE id = ?").run(now, refId);
      const ord = db.prepare('SELECT order_number FROM orders WHERE id = ?').get(refId) as { order_number: string };
      createNotification(
        customerId,
        `Payment Failed: ${ord.order_number}`,
        `${reason} You can retry UPI payment inside My Orders.`
      );
    } else if (refType === 'membership') {
      db.prepare("UPDATE membership_purchases SET payment_status = 'Failed', updated_at = ? WHERE id = ?").run(
        now,
        refId
      );
    }
  })();
}

apiRouter.post('/memberships/purchase', requireRole('customer'), async (req: AuthenticatedRequest, res: Response) => {
  const customerId = req.auth!.sub;
  const planId = Number(req.body?.plan_id);
  const upiApp = typeof req.body?.upi_app === 'string' && req.body.upi_app.trim() ? req.body.upi_app.trim() : 'Google Pay';
  const upiVpa = typeof req.body?.upi_vpa === 'string' ? req.body.upi_vpa.trim() : '';

  const plan = db
    .prepare('SELECT * FROM membership_plans WHERE id = ? AND is_active = 1')
    .get(planId) as Record<string, unknown> | undefined;
  if (!plan) {
    res.status(404).json({ error: 'Selected membership plan is unavailable.' });
    return;
  }

  const price = Number(plan.price || 0);
  if (price < 151) {
    res.status(400).json({
      error: 'Free membership activation is disabled. Minimum paid membership plan price is ₹151 with online payment and Admin verification.',
    });
    return;
  }

  const purchaseNumber = `MEM-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;
  const txnId = `NIMO-TXN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();

  let rzpOrder: { keyId: string; orderId: string; amountPaise: number } | null = null;
  try {
    rzpOrder = await createRazorpayOrderIfConfigured(price, purchaseNumber);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Payment gateway error.' });
    return;
  }

  const gatewayOrderId = rzpOrder?.orderId || `gw_mem_${crypto.randomBytes(6).toString('hex')}`;
  const gatewayName = rzpOrder ? 'RAZORPAY_UPI' : 'NIMO_UPI_GATEWAY';
  const settings = getSiteSettingsMap();

  const { purchaseId } = db.transaction(() => {
    const info = db
      .prepare(`
        INSERT INTO membership_purchases (
          purchase_number, customer_id, plan_id, plan_name, amount, discount_pct,
          validity_days, max_uses, payment_status, payment_txn_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?, ?)
      `)
      .run(
        purchaseNumber,
        customerId,
        Number(plan.id),
        String(plan.name),
        price,
        Number(plan.discount_pct),
        Number(plan.validity_days),
        Number(plan.max_uses),
        txnId,
        now,
        now
      );
    const pid = Number(info.lastInsertRowid);

    db.prepare(`
      INSERT INTO payment_transactions (
        txn_id, reference_type, reference_id, reference_code, customer_id,
        upi_app, upi_vpa, gateway_name, gateway_order_id, amount, currency, status, created_at, updated_at
      ) VALUES (?, 'membership', ?, ?, ?, ?, ?, ?, ?, ?, 'INR', 'Pending', ?, ?)
    `).run(txnId, pid, purchaseNumber, customerId, upiApp, upiVpa, gatewayName, gatewayOrderId, price, now, now);

    return { purchaseId: pid };
  })();

  res.status(201).json({
    activated: false,
    purchase_id: purchaseId,
    purchase_number: purchaseNumber,
    payment_status: 'Pending',
    payment_intent: {
      txn_id: txnId,
      gateway_order_id: gatewayOrderId,
      gateway_mode: rzpOrder ? 'razorpay' : 'upi_gateway',
      razorpay_key_id: rzpOrder?.keyId || null,
      amount: price,
      amount_paise: Math.round(price * 100),
      currency: 'INR',
      upi_app: upiApp,
      merchant_vpa: settings.upi_merchant_vpa,
      merchant_name: settings.upi_merchant_name,
      merchant_qr_url:
        settings.upi_qr_image_url || '/assets/aistudio/Screenshot_2026-12-03-20-05-25-419_com.phonepe.app-edit_d3e23532.jpg',
      upi_intent_url: buildUpiDeepLink(
        settings.upi_merchant_vpa,
        settings.upi_merchant_name,
        price,
        txnId,
        `NIMO ${String(plan.name)} Membership`
      ),
    },
  });
});

apiRouter.post('/payments/verify', requireRole('customer'), async (req: AuthenticatedRequest, res: Response) => {
  const customerId = req.auth!.sub;
  const txnId = typeof req.body?.txn_id === 'string' ? req.body.txn_id.trim() : '';
  const razorpayPaymentId = typeof req.body?.razorpay_payment_id === 'string' ? req.body.razorpay_payment_id.trim() : '';
  const razorpayOrderId = typeof req.body?.razorpay_order_id === 'string' ? req.body.razorpay_order_id.trim() : '';
  const razorpaySignature = typeof req.body?.razorpay_signature === 'string' ? req.body.razorpay_signature.trim() : '';

  if (!txnId) {
    res.status(400).json({ error: 'Transaction ID is required for verification.' });
    return;
  }

  const txn = db
    .prepare('SELECT * FROM payment_transactions WHERE txn_id = ? AND customer_id = ?')
    .get(txnId, customerId) as Record<string, unknown> | undefined;

  if (!txn) {
    res.status(404).json({ error: 'Payment transaction not found.' });
    return;
  }

  if (String(txn.status) === 'Paid') {
    res.json({ verified: true, status: 'Paid', transaction: txn });
    return;
  }

  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();

  if (keyId && keySecret && razorpayPaymentId && razorpayOrderId && razorpaySignature) {
    if (razorpayOrderId !== String(txn.gateway_order_id)) {
      markTransactionFailed(txn, 'Gateway order ID mismatch.', 'razorpay_verify');
      res.status(400).json({ verified: false, status: 'Failed', error: 'Order ID mismatch.' });
      return;
    }

    const expectedSig = crypto
      .createHmac('sha256', keySecret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');

    const sigA = Buffer.from(razorpaySignature);
    const sigB = Buffer.from(expectedSig);
    if (sigA.length !== sigB.length || !crypto.timingSafeEqual(sigA, sigB)) {
      markTransactionFailed(txn, 'Invalid payment gateway signature.', 'razorpay_verify');
      res.status(400).json({ verified: false, status: 'Failed', error: 'Signature verification failed.' });
      return;
    }

    try {
      const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const rzpRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpayPaymentId)}`, {
        headers: { Authorization: `Basic ${authHeader}` },
      });
      const rzpPay = (await rzpRes.json()) as {
        status?: string;
        amount?: number;
        currency?: string;
        order_id?: string;
      };
      const expectedPaise = Math.round(Number(txn.amount) * 100);
      if (
        !rzpRes.ok ||
        rzpPay.status !== 'captured' ||
        rzpPay.currency !== 'INR' ||
        rzpPay.amount !== expectedPaise ||
        rzpPay.order_id !== String(txn.gateway_order_id)
      ) {
        markTransactionFailed(txn, 'Razorpay payment status/amount check failed.', 'razorpay_api');
        res.status(400).json({
          verified: false,
          status: 'Failed',
          error: 'Payment has not been captured by gateway.',
        });
        return;
      }

      finalizeVerifiedTransaction(txn, 'razorpay_api', razorpayPaymentId, JSON.stringify(rzpPay));
      const updated = db.prepare('SELECT * FROM payment_transactions WHERE id = ?').get(Number(txn.id));
      res.json({ verified: true, status: 'Paid', transaction: updated });
      return;
    } catch {
      res.status(502).json({
        verified: false,
        status: 'Pending',
        error: 'Unable to reach Razorpay verification API. Payment Verification Pending.',
      });
      return;
    }
  }

  // Allow customer to attach a scanned UPI UTR / transaction reference for Admin Desk verification
  const utrRaw = typeof req.body?.utr_number === 'string' ? req.body.utr_number.trim().toUpperCase() : '';
  let latestTxn = txn;
  if (utrRaw) {
    if (!/^[A-Z0-9]{8,28}$/.test(utrRaw)) {
      res.status(400).json({ error: 'Enter a valid 8 to 28 character UPI UTR / reference number.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE payment_transactions
      SET gateway_payment_id = ?, updated_at = ?
      WHERE id = ? AND status != 'Paid'
    `).run(utrRaw, now, Number(txn.id));
    if (String(txn.reference_type) === 'order') {
      db.prepare('UPDATE orders SET payment_reference = ?, updated_at = ? WHERE id = ?').run(
        utrRaw,
        now,
        Number(txn.reference_id)
      );
    }
    latestTxn = db.prepare('SELECT * FROM payment_transactions WHERE id = ?').get(Number(txn.id)) as Record<
      string,
      unknown
    >;
  }

  // Never trust unverified client claims: return authoritative server status
  res.json({
    verified: String(latestTxn.status) === 'Paid',
    status: String(latestTxn.status),
    transaction: latestTxn,
    message:
      String(latestTxn.status) === 'Failed'
        ? String(latestTxn.failure_reason || 'Payment failed. Please retry.')
        : latestTxn.gateway_payment_id
        ? `UTR ${String(latestTxn.gateway_payment_id)} recorded. Payment Verification Pending until confirmed by merchant or gateway webhook.`
        : 'Payment Verification Pending. Scan QR or complete UPI transfer and await gateway webhook or admin confirmation.',
  });
});

apiRouter.post('/payments/webhook', (req: Request, res: Response) => {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  const signature = String(req.headers['x-razorpay-signature'] || '');
  const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;

  if (!webhookSecret) {
    res.status(503).json({ error: 'Payment webhook secret is not configured.' });
    return;
  }
  if (!rawBody || !signature) {
    res.status(400).json({ error: 'Missing webhook signature or payload.' });
    return;
  }

  const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  const sigA = Buffer.from(signature);
  const sigB = Buffer.from(expected);
  if (sigA.length !== sigB.length || !crypto.timingSafeEqual(sigA, sigB)) {
    res.status(401).json({ error: 'Invalid webhook signature.' });
    return;
  }

  const event = String(req.body?.event || '');
  const entity = req.body?.payload?.payment?.entity as
    | { id?: string; order_id?: string; amount?: number; currency?: string; status?: string; error_description?: string }
    | undefined;

  if (!entity?.order_id) {
    res.json({ ok: true, ignored: true });
    return;
  }

  const txn = db
    .prepare('SELECT * FROM payment_transactions WHERE gateway_order_id = ?')
    .get(String(entity.order_id)) as Record<string, unknown> | undefined;

  if (!txn) {
    res.status(404).json({ error: 'Transaction not found for webhook order.' });
    return;
  }

  if (String(txn.status) === 'Paid') {
    res.json({ ok: true, idempotent: true });
    return;
  }

  if (event === 'payment.captured' && entity.status === 'captured') {
    const expectedPaise = Math.round(Number(txn.amount) * 100);
    if (entity.currency !== 'INR' || Number(entity.amount) !== expectedPaise) {
      markTransactionFailed(txn, 'Webhook currency or amount mismatch.', 'razorpay_webhook');
      res.status(400).json({ error: 'Amount/currency mismatch.' });
      return;
    }
    finalizeVerifiedTransaction(txn, 'razorpay_webhook', String(entity.id || ''), rawBody.toString('utf8'));
    res.json({ ok: true });
    return;
  }

  if (event === 'payment.failed') {
    markTransactionFailed(
      txn,
      String(entity.error_description || 'UPI payment declined by bank.'),
      'razorpay_webhook'
    );
  }

  res.json({ ok: true });
});

apiRouter.get('/payments/history', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const rows = db
    .prepare('SELECT * FROM payment_transactions WHERE customer_id = ? ORDER BY id DESC LIMIT 50')
    .all(req.auth!.sub);
  res.json({ transactions: rows });
});

apiRouter.post('/orders/:id/retry-payment', requireRole('customer'), async (req: AuthenticatedRequest, res: Response) => {
  const orderId = Number(req.params.id);
  const customerId = req.auth!.sub;
  const upiApp = typeof req.body?.upi_app === 'string' && req.body.upi_app.trim() ? req.body.upi_app.trim() : 'Google Pay';
  const upiVpa = typeof req.body?.upi_vpa === 'string' ? req.body.upi_vpa.trim() : '';

  const order = db
    .prepare('SELECT * FROM orders WHERE id = ? AND customer_id = ?')
    .get(orderId, customerId) as Record<string, unknown> | undefined;
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (String(order.status) === 'Cancelled') {
    res.status(400).json({ error: 'Cannot pay for a cancelled order.' });
    return;
  }
  if (String(order.payment_status) === 'Paid') {
    res.status(400).json({ error: 'Order is already paid.' });
    return;
  }

  const payable = Number((Number(order.total_amount) - Number(order.wallet_used || 0)).toFixed(2));
  if (payable <= 0) {
    res.status(400).json({ error: 'No pending payable amount on this order.' });
    return;
  }

  let rzpOrder: { keyId: string; orderId: string; amountPaise: number } | null = null;
  try {
    rzpOrder = await createRazorpayOrderIfConfigured(payable, String(order.order_number));
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Payment gateway unavailable.' });
    return;
  }

  const txnId = `NIMO-TXN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const gatewayOrderId = rzpOrder?.orderId || `gw_ord_${crypto.randomBytes(6).toString('hex')}`;
  const gatewayName = rzpOrder ? 'RAZORPAY_UPI' : 'NIMO_UPI_GATEWAY';
  const now = new Date().toISOString();
  const settings = getSiteSettingsMap();

  db.transaction(() => {
    db.prepare(`
      UPDATE orders SET payment_method = 'ONLINE', payment_status = 'Pending', payment_txn_id = ?, updated_at = ?
      WHERE id = ?
    `).run(txnId, now, orderId);

    db.prepare(`
      INSERT INTO payment_transactions (
        txn_id, reference_type, reference_id, reference_code, customer_id,
        upi_app, upi_vpa, gateway_name, gateway_order_id, amount, currency, status, created_at, updated_at
      ) VALUES (?, 'order', ?, ?, ?, ?, ?, ?, ?, ?, 'INR', 'Pending', ?, ?)
    `).run(
      txnId,
      orderId,
      String(order.order_number),
      customerId,
      upiApp,
      upiVpa,
      gatewayName,
      gatewayOrderId,
      payable,
      now,
      now
    );
  })();

  res.json({
    payment_intent: {
      txn_id: txnId,
      gateway_order_id: gatewayOrderId,
      gateway_mode: rzpOrder ? 'razorpay' : 'upi_gateway',
      razorpay_key_id: rzpOrder?.keyId || null,
      amount: payable,
      amount_paise: Math.round(payable * 100),
      currency: 'INR',
      upi_app: upiApp,
      merchant_vpa: settings.upi_merchant_vpa,
      merchant_name: settings.upi_merchant_name,
      merchant_qr_url:
        settings.upi_qr_image_url || '/assets/aistudio/Screenshot_2026-12-03-20-05-25-419_com.phonepe.app-edit_d3e23532.jpg',
      upi_intent_url: buildUpiDeepLink(
        settings.upi_merchant_vpa,
        settings.upi_merchant_name,
        payable,
        txnId,
        `NIMO Order ${String(order.order_number)}`
      ),
    },
  });
});

// ============================================================================
// Checkout, Orders, Returns & Support (Customer)
// ============================================================================

apiRouter.post('/orders', requireRole('customer'), async (req: AuthenticatedRequest, res: Response) => {
  const customerId = req.auth!.sub;
  const paymentMethod = req.body?.payment_method === 'ONLINE' ? 'ONLINE' : req.body?.payment_method === 'WALLET' ? 'WALLET' : 'COD';
  const useWallet = Boolean(req.body?.use_wallet) || paymentMethod === 'WALLET';
  const upiApp = typeof req.body?.upi_app === 'string' && req.body.upi_app.trim() ? req.body.upi_app.trim() : 'Google Pay';
  const upiVpa = typeof req.body?.upi_vpa === 'string' ? req.body.upi_vpa.trim() : '';
  const couponCode = typeof req.body?.coupon_code === 'string' ? req.body.coupon_code.trim().toUpperCase() : '';
  const shippingAddress = req.body?.shipping_address;
  const buyNowItem = req.body?.buy_now_item;

  if (
    !shippingAddress ||
    !shippingAddress.full_name ||
    !shippingAddress.mobile ||
    !shippingAddress.line1 ||
    !shippingAddress.city ||
    !shippingAddress.state ||
    !shippingAddress.postal_code
  ) {
    res.status(400).json({ error: 'Complete shipping address details are required to place an order.' });
    return;
  }

  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId) as Record<string, unknown>;
  const settings = getSiteSettingsMap();
  const freeThreshold = Number(settings.free_shipping_threshold || 999);
  const stdShippingFee = Number(settings.standard_shipping_fee || 79);

  try {
    const result = db.transaction(() => {
      interface ResolvedLine {
        product_id: number;
        name: string;
        image_url: string;
        size: string;
        color: string;
        unit_price: number;
        quantity: number;
      }

      const lines: ResolvedLine[] = [];

      if (buyNowItem && buyNowItem.product_id) {
        const prod = db
          .prepare('SELECT id, name, image_url, price, stock, is_active FROM products WHERE id = ?')
          .get(Number(buyNowItem.product_id)) as Record<string, unknown> | undefined;
        const qty = Math.max(1, Number(buyNowItem.quantity) || 1);
        if (!prod || !prod.is_active) throw new Error('Selected product is unavailable.');
        if (Number(prod.stock) < qty) throw new Error(`Insufficient stock for ${String(prod.name)}.`);
        lines.push({
          product_id: Number(prod.id),
          name: String(prod.name),
          image_url: String(prod.image_url),
          size: String(buyNowItem.size || 'M'),
          color: String(buyNowItem.color || 'Default'),
          unit_price: Number(prod.price),
          quantity: qty,
        });
      } else {
        const cartRows = db
          .prepare(`
            SELECT ci.product_id, ci.size, ci.color, ci.quantity, p.name, p.image_url, p.price, p.stock, p.is_active
            FROM cart_items ci
            JOIN products p ON ci.product_id = p.id
            WHERE ci.customer_id = ?
          `)
          .all(customerId) as Record<string, unknown>[];

        if (cartRows.length === 0) throw new Error('Your shopping bag is empty.');
        for (const row of cartRows) {
          if (!row.is_active) throw new Error(`${String(row.name)} is no longer available.`);
          if (Number(row.stock) < Number(row.quantity)) {
            throw new Error(`Only ${Number(row.stock)} units remaining for ${String(row.name)}.`);
          }
          lines.push({
            product_id: Number(row.product_id),
            name: String(row.name),
            image_url: String(row.image_url),
            size: String(row.size),
            color: String(row.color),
            unit_price: Number(row.price),
            quantity: Number(row.quantity),
          });
        }
      }

      const subtotal = lines.reduce((sum, l) => sum + l.unit_price * l.quantity, 0);
      const verifiedMembership = evaluateVerifiedMembership(customer);
      const membershipPct = verifiedMembership.discount_pct;
      const membershipDiscount = Number(((subtotal * membershipPct) / 100).toFixed(2));

      let couponDiscount = 0;
      let appliedCouponId: number | null = null;
      let appliedCouponCode = '';
      if (couponCode) {
        const evalRes = evaluateCouponForCustomer(couponCode, customerId, subtotal - membershipDiscount);
        if ('error' in evalRes) throw new Error(evalRes.error);
        couponDiscount = evalRes.coupon.discount_amount;
        appliedCouponId = evalRes.coupon.id;
        appliedCouponCode = evalRes.coupon.code;
      }

      const afterDiscounts = Math.max(0, subtotal - membershipDiscount - couponDiscount);
      const freeShippingTier =
        verifiedMembership.eligible &&
        (String(customer.membership_tier) === 'Gold' || String(customer.membership_tier) === 'Obsidian');
      const shippingFee = afterDiscounts >= freeThreshold || freeShippingTier ? 0 : stdShippingFee;
      const orderTotalBeforeWallet = Number((afterDiscounts + shippingFee).toFixed(2));

      const availableWallet = Number(customer.wallet_balance || 0);
      const walletUsed = useWallet ? Number(Math.min(availableWallet, orderTotalBeforeWallet).toFixed(2)) : 0;
      const payableRemainder = Number((orderTotalBeforeWallet - walletUsed).toFixed(2));

      if (paymentMethod === 'WALLET' && payableRemainder > 0) {
        throw new Error('Insufficient NIMO Wallet balance. Select COD or Online UPI for the remaining amount.');
      }

      // Paid only if wallet settled the full amount; Online UPI always starts Pending until server-side gateway verification
      const finalPaymentStatus = payableRemainder === 0 ? 'Paid' : 'Pending';
      const estDays = freeShippingTier ? 2 : 4;
      const estDate = computeEstimatedDelivery(estDays);
      const now = new Date().toISOString();
      const orderNumber = `NM-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;
      const txnId =
        payableRemainder > 0 && paymentMethod === 'ONLINE'
          ? `NIMO-TXN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`
          : '';

      const orderInfo = db
        .prepare(`
          INSERT INTO orders (
            order_number, customer_id, status, payment_method, payment_status, payment_reference, payment_txn_id,
            membership_plan_id, subtotal, membership_discount, coupon_code, coupon_discount, wallet_used, shipping_fee,
            total_amount, shipping_address_json, estimated_delivery_date, tracking_note, created_at, updated_at
          ) VALUES (?, ?, 'Placed', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          orderNumber,
          customerId,
          paymentMethod,
          finalPaymentStatus,
          payableRemainder === 0 && walletUsed > 0 ? 'WALLET-PAID' : '',
          txnId,
          customer.membership_plan_id ? Number(customer.membership_plan_id) : null,
          Number(subtotal.toFixed(2)),
          membershipDiscount,
          appliedCouponCode,
          couponDiscount,
          walletUsed,
          shippingFee,
          orderTotalBeforeWallet,
          JSON.stringify(shippingAddress),
          estDate,
          paymentMethod === 'ONLINE' && payableRemainder > 0
            ? 'Payment Verification Pending via UPI Gateway.'
            : 'Order placed and awaiting seller confirmation.',
          now,
          now
        );

      const orderId = Number(orderInfo.lastInsertRowid);

      if (membershipDiscount > 0) {
        db.prepare('UPDATE customers SET membership_usage_count = membership_usage_count + 1 WHERE id = ?').run(
          customerId
        );
      }

      if (walletUsed > 0) {
        db.prepare('UPDATE customers SET wallet_balance = wallet_balance - ? WHERE id = ?').run(walletUsed, customerId);
        db.prepare(
          'INSERT INTO wallet_transactions (customer_id, type, amount, description, reference_id, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(customerId, 'debit', walletUsed, `Order Payment (${orderNumber})`, orderNumber, now);
      }

      const insertItem = db.prepare(`
        INSERT INTO order_items (order_id, product_id, product_name, product_image, size, color, unit_price, quantity)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const decStock = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?');

      for (const line of lines) {
        const stockRes = decStock.run(line.quantity, line.product_id, line.quantity);
        if (stockRes.changes === 0) throw new Error(`Insufficient stock for ${line.name}.`);
        insertItem.run(
          orderId,
          line.product_id,
          line.name,
          line.image_url,
          line.size,
          line.color,
          line.unit_price,
          line.quantity
        );
      }

      if (appliedCouponId) {
        db.prepare(
          'INSERT INTO coupon_redemptions (coupon_id, customer_id, order_id, redeemed_at) VALUES (?, ?, ?, ?)'
        ).run(appliedCouponId, customerId, orderId, now);
      }

      if (!buyNowItem) {
        db.prepare('DELETE FROM cart_items WHERE customer_id = ?').run(customerId);
      }

      const earnedPoints = Math.max(5, Math.floor(orderTotalBeforeWallet / 50));
      db.prepare('UPDATE customers SET reward_points = reward_points + ? WHERE id = ?').run(earnedPoints, customerId);

      createNotification(
        customerId,
        `Order ${orderNumber} Placed`,
        paymentMethod === 'ONLINE' && payableRemainder > 0
          ? `Total ${formatInr(orderTotalBeforeWallet)}. UPI Payment Verification Pending.`
          : `Total ${formatInr(orderTotalBeforeWallet)}. Estimated delivery by ${estDate}.`
      );

      if (orderTotalBeforeWallet >= 2500) {
        const highValueRule = db
          .prepare("SELECT * FROM auto_coupon_rules WHERE trigger_event = 'high_value_order' AND is_enabled = 1")
          .get() as Record<string, unknown> | undefined;
        if (highValueRule) {
          issueAutoCouponForCustomer(highValueRule, customerId, now);
        }
      }

      return { orderId, orderNumber, txnId, payableRemainder };
    })();

    let paymentIntent: Record<string, unknown> | null = null;
    if (result.payableRemainder > 0 && paymentMethod === 'ONLINE') {
      let rzpOrder: { keyId: string; orderId: string; amountPaise: number } | null = null;
      try {
        rzpOrder = await createRazorpayOrderIfConfigured(result.payableRemainder, result.orderNumber);
      } catch {
        // fallback to server UPI gateway order ID
      }
      const gatewayOrderId = rzpOrder?.orderId || `gw_ord_${crypto.randomBytes(6).toString('hex')}`;
      const gatewayName = rzpOrder ? 'RAZORPAY_UPI' : 'NIMO_UPI_GATEWAY';
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO payment_transactions (
          txn_id, reference_type, reference_id, reference_code, customer_id,
          upi_app, upi_vpa, gateway_name, gateway_order_id, amount, currency, status, created_at, updated_at
        ) VALUES (?, 'order', ?, ?, ?, ?, ?, ?, ?, ?, 'INR', 'Pending', ?, ?)
      `).run(
        result.txnId,
        result.orderId,
        result.orderNumber,
        customerId,
        upiApp,
        upiVpa,
        gatewayName,
        gatewayOrderId,
        result.payableRemainder,
        now,
        now
      );

      paymentIntent = {
        txn_id: result.txnId,
        gateway_order_id: gatewayOrderId,
        gateway_mode: rzpOrder ? 'razorpay' : 'upi_gateway',
        razorpay_key_id: rzpOrder?.keyId || null,
        amount: result.payableRemainder,
        amount_paise: Math.round(result.payableRemainder * 100),
        currency: 'INR',
        upi_app: upiApp,
        merchant_vpa: settings.upi_merchant_vpa,
        merchant_name: settings.upi_merchant_name,
        merchant_qr_url:
          settings.upi_qr_image_url || '/assets/aistudio/Screenshot_2026-12-03-20-05-25-419_com.phonepe.app-edit_d3e23532.jpg',
        upi_intent_url: buildUpiDeepLink(
          settings.upi_merchant_vpa,
          settings.upi_merchant_name,
          result.payableRemainder,
          result.txnId,
          `NIMO Order ${result.orderNumber}`
        ),
      };
    }

    const createdOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(result.orderId) as Record<string, unknown>;
    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(result.orderId);
    res.status(201).json({
      order: {
        ...createdOrder,
        shipping_address: JSON.parse(String(createdOrder.shipping_address_json)),
        items,
      },
      payment_intent: paymentIntent,
    });
  } catch (err: unknown) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to place order.' });
  }
});

apiRouter.get('/orders', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const orders = db
    .prepare(`
      SELECT o.*, db_boy.name as delivery_boy_name, db_boy.mobile as delivery_boy_mobile, db_boy.delivery_boy_code as delivery_boy_code
      FROM orders o
      LEFT JOIN delivery_boys db_boy ON o.delivery_boy_id = db_boy.id
      WHERE o.customer_id = ?
      ORDER BY o.id DESC
    `)
    .all(req.auth!.sub) as Record<string, unknown>[];

  const enriched = orders.map((o) => ({
    ...o,
    shipping_address: JSON.parse(String(o.shipping_address_json)),
    items: db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(Number(o.id)),
    return_request: db.prepare('SELECT * FROM returns WHERE order_id = ? ORDER BY id DESC LIMIT 1').get(Number(o.id)) || null,
  }));
  res.json({ orders: enriched });
});

apiRouter.post('/orders/:id/cancel', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const orderId = Number(req.params.id);
  const customerId = req.auth!.sub;
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 240) : '';
  const order = db
    .prepare('SELECT * FROM orders WHERE id = ? AND customer_id = ?')
    .get(orderId, customerId) as Record<string, unknown> | undefined;

  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (!['Placed', 'Confirmed', 'Packed'].includes(String(order.status))) {
    res.status(400).json({ error: `Cannot cancel an order that is already ${String(order.status)}.` });
    return;
  }

  db.transaction(() => {
    const items = db.prepare('SELECT product_id, quantity FROM order_items WHERE order_id = ?').all(orderId) as {
      product_id: number;
      quantity: number;
    }[];
    const restoreStock = db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?');
    for (const item of items) restoreStock.run(item.quantity, item.product_id);

    const paidAmount = order.payment_status === 'Paid' ? Number(order.total_amount) : Number(order.wallet_used || 0);
    const now = new Date().toISOString();
    if (paidAmount > 0) {
      db.prepare('UPDATE customers SET wallet_balance = wallet_balance + ? WHERE id = ?').run(paidAmount, customerId);
      db.prepare(
        'INSERT INTO wallet_transactions (customer_id, type, amount, description, reference_id, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(
        customerId,
        'credit',
        paidAmount,
        `Instant Refund for Cancelled Order ${String(order.order_number)}`,
        String(order.order_number),
        now
      );
    }

    const nextPaymentStatus = order.payment_status === 'Paid' ? 'Refunded' : String(order.payment_status);
    const trackingNote = reason ? `Order cancelled by customer: ${reason}` : 'Order cancelled by customer.';
    db.prepare(`
      UPDATE orders
      SET status = 'Cancelled', payment_status = ?, cancellation_reason = ?, tracking_note = ?, updated_at = ?
      WHERE id = ?
    `).run(nextPaymentStatus, reason, trackingNote, now, orderId);

    createNotification(
      customerId,
      `Order ${String(order.order_number)} Cancelled`,
      paidAmount > 0
        ? `Your order was cancelled and ${formatInr(paidAmount)} was refunded to your NIMO Wallet.`
        : 'Your order has been cancelled.'
    );
  })();

  res.json({ ok: true });
});

apiRouter.post('/orders/:id/return', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const orderId = Number(req.params.id);
  const customerId = req.auth!.sub;
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  const resolution =
    req.body?.resolution === 'replacement'
      ? 'replacement'
      : req.body?.resolution === 'refund_original'
      ? 'refund_original'
      : 'refund_wallet';

  if (reason.length < 5) {
    res.status(400).json({ error: 'Please specify a return reason (at least 5 characters).' });
    return;
  }

  const order = db
    .prepare('SELECT * FROM orders WHERE id = ? AND customer_id = ?')
    .get(orderId, customerId) as Record<string, unknown> | undefined;

  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (String(order.status) !== 'Delivered') {
    res.status(400).json({ error: 'Returns can only be requested after delivery.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM returns WHERE order_id = ?').get(orderId);
  if (existing) {
    res.status(409).json({ error: 'A return request already exists for this order.' });
    return;
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`
      INSERT INTO returns (order_id, order_number, customer_id, reason, resolution, status, refund_amount, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'Requested', ?, ?, ?)
    `).run(orderId, String(order.order_number), customerId, reason, resolution, Number(order.total_amount), now, now);

    db.prepare("UPDATE orders SET tracking_note = 'Return requested by customer.', updated_at = ? WHERE id = ?").run(
      now,
      orderId
    );
    createNotification(
      customerId,
      `Return Requested: ${String(order.order_number)}`,
      `Your ${resolution.replace('_', ' ')} request has been submitted for review.`
    );
  })();

  res.status(201).json({ ok: true });
});

apiRouter.get('/returns', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const rows = db.prepare('SELECT * FROM returns WHERE customer_id = ? ORDER BY id DESC').all(req.auth!.sub);
  res.json({ returns: rows });
});

apiRouter.get('/support', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const tickets = db
    .prepare('SELECT * FROM support_tickets WHERE customer_id = ? ORDER BY id DESC')
    .all(req.auth!.sub);
  res.json({ tickets });
});

apiRouter.post('/support', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';
  const category = typeof req.body?.category === 'string' ? req.body.category.trim() : 'Order Issue';
  const orderNumber = typeof req.body?.order_number === 'string' ? req.body.order_number.trim() : '';
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';

  if (subject.length < 3 || message.length < 5) {
    res.status(400).json({ error: 'Please provide both a subject and a detailed message.' });
    return;
  }
  const now = new Date().toISOString();
  const info = db
    .prepare(`
      INSERT INTO support_tickets (customer_id, subject, category, order_number, message, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'Open', ?, ?)
    `)
    .run(req.auth!.sub, subject, category, orderNumber, message, now, now);

  const ticket = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(Number(info.lastInsertRowid));
  res.status(201).json({ ticket });
});

apiRouter.post('/products/:id/reviews', requireRole('customer'), (req: AuthenticatedRequest, res: Response) => {
  const productId = Number(req.params.id);
  const customerId = req.auth!.sub;
  const rating = Number(req.body?.rating);
  const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim() : '';

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    res.status(400).json({ error: 'Rating must be between 1 and 5 stars.' });
    return;
  }
  if (comment.length < 3) {
    res.status(400).json({ error: 'Please write a brief review comment.' });
    return;
  }

  const product = db.prepare('SELECT id FROM products WHERE id = ?').get(productId);
  if (!product) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const customer = db.prepare('SELECT name FROM customers WHERE id = ?').get(customerId) as { name: string };
  db.prepare(
    'INSERT INTO reviews (product_id, customer_id, customer_name, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(productId, customerId, customer.name, rating, comment, new Date().toISOString());

  const reviews = db
    .prepare('SELECT id, customer_name, rating, comment, created_at FROM reviews WHERE product_id = ? ORDER BY id DESC')
    .all(productId);
  res.status(201).json({ reviews });
});

// ============================================================================
// Admin Authentication & Portal APIs
// ============================================================================

apiRouter.get('/admin/status', (_req: Request, res: Response) => {
  const envConfigured = Boolean(process.env.ADMIN_EMAIL?.trim() && process.env.ADMIN_PASSWORD?.trim());
  const dbAdminCount = (db.prepare('SELECT COUNT(*) as c FROM admins').get() as { c: number }).c;
  res.json({ configured: envConfigured || dbAdminCount > 0, using_env: envConfigured });
});

apiRouter.post('/admin/bootstrap', (req: Request, res: Response) => {
  const envConfigured = Boolean(process.env.ADMIN_EMAIL?.trim() && process.env.ADMIN_PASSWORD?.trim());
  if (envConfigured) {
    res.status(403).json({ error: 'Admin credentials are already configured via environment secrets.' });
    return;
  }

  const existingCount = (db.prepare('SELECT COUNT(*) as c FROM admins').get() as { c: number }).c;
  if (existingCount > 0) {
    res.status(403).json({ error: 'Admin account has already been claimed. Please sign in.' });
    return;
  }

  const name = typeof req.body?.name === 'string' && req.body.name.trim() ? req.body.name.trim() : 'Store Administrator';
  const email = normalizeEmail(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email) {
    res.status(400).json({ error: 'Please enter a valid Admin Gmail address.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Admin password must be at least 8 characters.' });
    return;
  }

  const info = db
    .prepare('INSERT INTO admins (name, email, password_hash, created_at) VALUES (?, ?, ?, ?)')
    .run(name, email, hashPassword(password), new Date().toISOString());

  const adminId = Number(info.lastInsertRowid);
  const token = signToken({ sub: adminId, role: 'admin', email });

  res.status(201).json({ token, role: 'admin', user: { id: adminId, name, email } });
});

apiRouter.post('/admin/login', (req: Request, res: Response) => {
  const email = normalizeEmail(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    res.status(400).json({ error: 'Admin Gmail and password are required.' });
    return;
  }

  const envEmail = process.env.ADMIN_EMAIL ? normalizeEmail(process.env.ADMIN_EMAIL) : null;
  const envPassword = process.env.ADMIN_PASSWORD ? process.env.ADMIN_PASSWORD.trim() : '';

  if (envEmail && envPassword) {
    const emailMatches = email === envEmail;
    const passBufA = Buffer.from(password);
    const passBufB = Buffer.from(envPassword);
    const passMatches = passBufA.length === passBufB.length && crypto.timingSafeEqual(passBufA, passBufB);
    if (!emailMatches || !passMatches) {
      res.status(401).json({ error: 'Invalid admin Gmail or password.' });
      return;
    }
    const token = signToken({ sub: 1, role: 'admin', email: envEmail });
    res.json({ token, role: 'admin', user: { id: 1, name: 'Store Administrator', email: envEmail } });
    return;
  }

  const admin = db.prepare('SELECT * FROM admins WHERE email = ?').get(email) as Record<string, unknown> | undefined;
  if (!admin || !verifyPassword(password, String(admin.password_hash))) {
    res.status(401).json({ error: 'Invalid admin Gmail or password.' });
    return;
  }

  const adminId = Number(admin.id);
  const token = signToken({ sub: adminId, role: 'admin', email: String(admin.email) });
  res.json({
    token,
    role: 'admin',
    user: { id: adminId, name: String(admin.name), email: String(admin.email) },
  });
});

apiRouter.get('/admin/dashboard', requireRole('admin'), (_req: Request, res: Response) => {
  const totals = db
    .prepare(`
      SELECT
        COUNT(*) as total_orders,
        COALESCE(SUM(CASE WHEN status != 'Cancelled' THEN total_amount ELSE 0 END), 0) as gross_revenue,
        COALESCE(SUM(CASE WHEN payment_status = 'Paid' THEN total_amount ELSE 0 END), 0) as collected_revenue,
        COALESCE(SUM(CASE WHEN status = 'Delivered' THEN 1 ELSE 0 END), 0) as delivered_orders,
        COALESCE(SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END), 0) as cancelled_orders
      FROM orders
    `)
    .get() as Record<string, unknown>;

  const customerCount = (db.prepare('SELECT COUNT(*) as c FROM customers').get() as { c: number }).c;
  const productCount = (db.prepare('SELECT COUNT(*) as c FROM products WHERE is_active = 1').get() as { c: number }).c;
  const openReturns = (db.prepare("SELECT COUNT(*) as c FROM returns WHERE status IN ('Requested', 'Approved')").get() as { c: number }).c;
  const openTickets = (db.prepare("SELECT COUNT(*) as c FROM support_tickets WHERE status != 'Resolved'").get() as { c: number }).c;
  const lowStock = db
    .prepare('SELECT id, name, stock, price FROM products WHERE is_active = 1 AND stock <= 15 ORDER BY stock ASC LIMIT 6')
    .all();

  const statusBreakdown = db
    .prepare('SELECT status, COUNT(*) as count, COALESCE(SUM(total_amount), 0) as revenue FROM orders GROUP BY status')
    .all();

  const categorySales = db
    .prepare(`
      SELECT c.name as category_name,
        COALESCE(SUM(oi.quantity), 0) as units_sold,
        COALESCE(SUM(oi.unit_price * oi.quantity), 0) as revenue
      FROM categories c
      LEFT JOIN products p ON p.category_id = c.id
      LEFT JOIN order_items oi ON oi.product_id = p.id
      LEFT JOIN orders o ON oi.order_id = o.id AND o.status != 'Cancelled'
      GROUP BY c.id
      ORDER BY revenue DESC
    `)
    .all();

  res.json({
    summary: {
      total_orders: Number(totals.total_orders || 0),
      gross_revenue: Number(Number(totals.gross_revenue || 0).toFixed(2)),
      collected_revenue: Number(Number(totals.collected_revenue || 0).toFixed(2)),
      delivered_orders: Number(totals.delivered_orders || 0),
      cancelled_orders: Number(totals.cancelled_orders || 0),
      total_customers: customerCount,
      active_products: productCount,
      open_returns: openReturns,
      open_tickets: openTickets,
    },
    low_stock: lowStock,
    status_breakdown: statusBreakdown,
    category_sales: categorySales,
  });
});

apiRouter.get('/admin/products', requireRole('admin'), (_req: Request, res: Response) => {
  const rows = db
    .prepare(`
      SELECT p.*, c.name as category_name, c.slug as category_slug
      FROM products p
      JOIN categories c ON p.category_id = c.id
      ORDER BY p.id DESC
    `)
    .all() as Record<string, unknown>[];
  res.json({ products: rows.map(mapProductRow) });
});

apiRouter.post(
  '/admin/upload',
  requireRole('admin'),
  (req: Request, res: Response, next) => {
    const isReel = req.query.type === 'reel';
    const mw = isReel ? uploadReelMedia.array('files', 1) : uploadProductImages.array('files', 8);
    mw(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'File upload failed.' });
        return;
      }
      next();
    });
  },
  (req: Request, res: Response) => {
    const files = (req.files as Express.Multer.File[]) || [];
    if (files.length === 0) {
      res.status(400).json({ error: 'Please select at least one file to upload.' });
      return;
    }
    const subDir = req.query.type === 'reel' ? 'reels' : 'products';
    const urls = files.map((f) => `/uploads/${subDir}/${path.basename(f.filename)}`);
    res.status(201).json({ urls });
  }
);

apiRouter.post('/admin/products', requireRole('admin'), (req: Request, res: Response) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const brand = typeof req.body?.brand === 'string' && req.body.brand.trim() ? req.body.brand.trim() : 'NIMO Studio';
  const categoryId = Number(req.body?.category_id);
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const price = Number(req.body?.price);
  const compareAt = req.body?.compare_at_price ? Number(req.body.compare_at_price) : null;
  const stock = Math.max(0, Number(req.body?.stock || 0));
  const rawGallery = Array.isArray(req.body?.gallery)
    ? req.body.gallery.filter((u: unknown) => typeof u === 'string' && isValidUrlOrLocalImage(u.trim()))
    : [];
  const imageUrl =
    typeof req.body?.image_url === 'string' && isValidUrlOrLocalImage(req.body.image_url.trim())
      ? req.body.image_url.trim()
      : rawGallery[0] || '';
  const gallery = rawGallery.length > 0 ? rawGallery : imageUrl ? [imageUrl] : [];

  const sizes = Array.isArray(req.body?.sizes) && req.body.sizes.length ? req.body.sizes : ['S', 'M', 'L', 'XL'];
  const colors =
    Array.isArray(req.body?.colors) && req.body.colors.length
      ? req.body.colors
      : [{ name: 'Obsidian', hex: '#18181B' }];
  const isFeatured = req.body?.is_featured ? 1 : 0;
  const isNewArrival = req.body?.is_new_arrival ? 1 : 0;
  const isTrending = req.body?.is_trending ? 1 : 0;
  const isBestSeller = req.body?.is_best_seller ? 1 : 0;

  if (!name || !categoryId || !description || Number.isNaN(price) || price <= 0) {
    res.status(400).json({ error: 'Name, category, description, and valid price are required.' });
    return;
  }
  if (!isValidUrlOrLocalImage(imageUrl)) {
    res.status(400).json({ error: 'Please upload or select at least one valid product photo.' });
    return;
  }

  const slug = `${slugify(name)}-${crypto.randomBytes(2).toString('hex')}`;
  const now = new Date().toISOString();
  const info = db
    .prepare(`
      INSERT INTO products (
        name, slug, brand, category_id, description, price, compare_at_price, stock,
        sizes_json, colors_json, image_url, gallery_json, is_featured, is_new_arrival, is_trending, is_best_seller, is_active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `)
    .run(
      name,
      slug,
      brand,
      categoryId,
      description,
      price,
      compareAt,
      stock,
      JSON.stringify(sizes),
      JSON.stringify(colors),
      imageUrl,
      JSON.stringify(gallery),
      isFeatured,
      isNewArrival,
      isTrending,
      isBestSeller,
      now
    );

  const created = db
    .prepare(`
      SELECT p.*, c.name as category_name, c.slug as category_slug
      FROM products p JOIN categories c ON p.category_id = c.id
      WHERE p.id = ?
    `)
    .get(Number(info.lastInsertRowid)) as Record<string, unknown>;
  res.status(201).json({ product: mapProductRow(created) });
});

apiRouter.put('/admin/products/:id', requireRole('admin'), (req: Request, res: Response) => {
  const productId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(productId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const name = typeof req.body?.name === 'string' && req.body.name.trim() ? req.body.name.trim() : String(existing.name);
  const brand = typeof req.body?.brand === 'string' && req.body.brand.trim() ? req.body.brand.trim() : String(existing.brand || 'NIMO Studio');
  const categoryId = req.body?.category_id ? Number(req.body.category_id) : Number(existing.category_id);
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : String(existing.description);
  const price = req.body?.price != null ? Number(req.body.price) : Number(existing.price);
  const compareAt =
    req.body?.compare_at_price !== undefined
      ? req.body.compare_at_price
        ? Number(req.body.compare_at_price)
        : null
      : (existing.compare_at_price as number | null);
  const stock = req.body?.stock != null ? Math.max(0, Number(req.body.stock)) : Number(existing.stock);

  const rawGallery = Array.isArray(req.body?.gallery)
    ? req.body.gallery.filter((u: unknown) => typeof u === 'string' && isValidUrlOrLocalImage(u.trim()))
    : null;

  const imageUrl =
    typeof req.body?.image_url === 'string' && isValidUrlOrLocalImage(req.body.image_url.trim())
      ? req.body.image_url.trim()
      : rawGallery && rawGallery.length > 0
      ? rawGallery[0]
      : String(existing.image_url);

  const galleryJson = rawGallery
    ? JSON.stringify(rawGallery.length > 0 ? rawGallery : [imageUrl])
    : String(existing.gallery_json);

  const sizesJson = Array.isArray(req.body?.sizes) ? JSON.stringify(req.body.sizes) : String(existing.sizes_json);
  const colorsJson = Array.isArray(req.body?.colors) ? JSON.stringify(req.body.colors) : String(existing.colors_json);
  const isFeatured = req.body?.is_featured !== undefined ? (req.body.is_featured ? 1 : 0) : Number(existing.is_featured);
  const isNewArrival = req.body?.is_new_arrival !== undefined ? (req.body.is_new_arrival ? 1 : 0) : Number(existing.is_new_arrival);
  const isTrending = req.body?.is_trending !== undefined ? (req.body.is_trending ? 1 : 0) : Number(existing.is_trending || 0);
  const isBestSeller = req.body?.is_best_seller !== undefined ? (req.body.is_best_seller ? 1 : 0) : Number(existing.is_best_seller || 0);
  const isActive = req.body?.is_active !== undefined ? (req.body.is_active ? 1 : 0) : Number(existing.is_active);

  db.prepare(`
    UPDATE products SET
      name = ?, brand = ?, category_id = ?, description = ?, price = ?, compare_at_price = ?, stock = ?,
      sizes_json = ?, colors_json = ?, image_url = ?, gallery_json = ?, is_featured = ?, is_new_arrival = ?, is_trending = ?, is_best_seller = ?, is_active = ?
    WHERE id = ?
  `).run(
    name,
    brand,
    categoryId,
    description,
    price,
    compareAt,
    stock,
    sizesJson,
    colorsJson,
    imageUrl,
    galleryJson,
    isFeatured,
    isNewArrival,
    isTrending,
    isBestSeller,
    isActive,
    productId
  );

  const updated = db
    .prepare(`
      SELECT p.*, c.name as category_name, c.slug as category_slug
      FROM products p JOIN categories c ON p.category_id = c.id
      WHERE p.id = ?
    `)
    .get(productId) as Record<string, unknown>;
  res.json({ product: mapProductRow(updated) });
});

apiRouter.delete('/admin/products/:id', requireRole('admin'), (req: Request, res: Response) => {
  const productId = Number(req.params.id);
  const orderRefs = (db.prepare('SELECT COUNT(*) as c FROM order_items WHERE product_id = ?').get(productId) as { c: number }).c;
  if (orderRefs === 0 && req.query.hard === 'true') {
    db.prepare('DELETE FROM products WHERE id = ?').run(productId);
  } else {
    db.prepare('UPDATE products SET is_active = 0 WHERE id = ?').run(productId);
  }
  res.json({ ok: true, archived_instead: orderRefs > 0 });
});

apiRouter.get('/admin/categories', requireRole('admin'), (_req: Request, res: Response) => {
  res.json({ categories: db.prepare('SELECT * FROM categories ORDER BY sort_order ASC, id ASC').all() });
});

apiRouter.post('/admin/categories', requireRole('admin'), (req: Request, res: Response) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const sortOrder = Number(req.body?.sort_order || 10);
  if (!name) {
    res.status(400).json({ error: 'Category name is required.' });
    return;
  }
  const slug = slugify(name);
  try {
    const info = db
      .prepare('INSERT INTO categories (name, slug, description, sort_order) VALUES (?, ?, ?, ?)')
      .run(name, slug, description, sortOrder);
    res.status(201).json({ category: db.prepare('SELECT * FROM categories WHERE id = ?').get(Number(info.lastInsertRowid)) });
  } catch {
    res.status(409).json({ error: 'Category already exists.' });
  }
});

apiRouter.delete('/admin/categories/:id', requireRole('admin'), (req: Request, res: Response) => {
  const catId = Number(req.params.id);
  const count = (db.prepare('SELECT COUNT(*) as c FROM products WHERE category_id = ? AND is_active = 1').get(catId) as { c: number }).c;
  if (count > 0) {
    res.status(400).json({ error: 'Move or archive products in this category before deleting it.' });
    return;
  }
  db.prepare('DELETE FROM categories WHERE id = ?').run(catId);
  res.json({ ok: true });
});

apiRouter.get('/admin/offers', requireRole('admin'), (_req: Request, res: Response) => {
  const offers = db.prepare('SELECT * FROM offers ORDER BY id DESC').all() as Record<string, unknown>[];
  res.json({ offers: offers.map((o) => ({ ...o, is_active: Boolean(o.is_active) })) });
});

apiRouter.post('/admin/offers', requireRole('admin'), (req: Request, res: Response) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const subtitle = typeof req.body?.subtitle === 'string' ? req.body.subtitle.trim() : '';
  const badgeText = typeof req.body?.badge_text === 'string' ? req.body.badge_text.trim() : 'LIMITED OFFER';
  const discountPct = Number(req.body?.discount_pct || 0);
  const categorySlug = typeof req.body?.category_slug === 'string' ? req.body.category_slug.trim() : '';
  const bannerImage = typeof req.body?.banner_image === 'string' ? req.body.banner_image.trim() : '';

  if (!title || !subtitle) {
    res.status(400).json({ error: 'Offer title and subtitle are required.' });
    return;
  }
  const info = db
    .prepare(`
      INSERT INTO offers (title, subtitle, badge_text, discount_pct, category_slug, banner_image, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
    `)
    .run(title, subtitle, badgeText, discountPct, categorySlug, bannerImage, new Date().toISOString());

  const offer = db.prepare('SELECT * FROM offers WHERE id = ?').get(Number(info.lastInsertRowid)) as Record<string, unknown>;
  res.status(201).json({ offer: { ...offer, is_active: Boolean(offer.is_active) } });
});

apiRouter.delete('/admin/offers/:id', requireRole('admin'), (req: Request, res: Response) => {
  db.prepare('DELETE FROM offers WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

apiRouter.get('/admin/coupons', requireRole('admin'), (_req: Request, res: Response) => {
  const coupons = db
    .prepare(`
      SELECT c.*, (SELECT COUNT(*) FROM coupon_redemptions cr WHERE cr.coupon_id = c.id) as redemptions_count
      FROM coupons c
      ORDER BY c.id DESC
    `)
    .all() as Record<string, unknown>[];
  res.json({
    coupons: coupons.map((c) => ({
      ...c,
      is_one_time_per_user: Boolean(c.is_one_time_per_user),
      is_single_global_use: Boolean(c.is_single_global_use),
      is_active: Boolean(c.is_active),
    })),
  });
});

apiRouter.post('/admin/coupons', requireRole('admin'), (req: Request, res: Response) => {
  const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const discountType =
    req.body?.discount_type === 'flat'
      ? 'flat'
      : req.body?.discount_type === 'wallet_cash'
      ? 'wallet_cash'
      : 'percent';
  const discountValue = Number(req.body?.discount_value);
  const minOrder = discountType === 'wallet_cash' ? 0 : Number(req.body?.min_order_amount || 0);
  const maxDiscount = req.body?.max_discount ? Number(req.body.max_discount) : null;
  const isOneTimePerUser = req.body?.is_one_time_per_user !== false ? 1 : 0;
  const isSingleGlobalUse = req.body?.is_single_global_use ? 1 : 0;

  if (!code || !title || Number.isNaN(discountValue) || discountValue <= 0) {
    res.status(400).json({ error: 'Valid coupon code, title, and discount value are required.' });
    return;
  }

  try {
    const info = db
      .prepare(`
        INSERT INTO coupons (
          code, title, discount_type, discount_value, min_order_amount, max_discount,
          is_one_time_per_user, is_single_global_use, source, is_active, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'admin', 1, ?)
      `)
      .run(
        code,
        title,
        discountType,
        discountValue,
        minOrder,
        maxDiscount,
        isOneTimePerUser,
        isSingleGlobalUse,
        new Date().toISOString()
      );
    res.status(201).json({ coupon: db.prepare('SELECT * FROM coupons WHERE id = ?').get(Number(info.lastInsertRowid)) });
  } catch {
    res.status(409).json({ error: 'A coupon with this code already exists.' });
  }
});

apiRouter.post('/admin/coupons/issue', requireRole('admin'), (req: Request, res: Response) => {
  const customerId = Number(req.body?.customer_id);
  const title = typeof req.body?.title === 'string' && req.body.title.trim() ? req.body.title.trim() : 'Personal VIP Reward';
  const discountType =
    req.body?.discount_type === 'flat'
      ? 'flat'
      : req.body?.discount_type === 'wallet_cash'
      ? 'wallet_cash'
      : 'percent';
  const discountValue = Number(req.body?.discount_value);
  const minOrder = discountType === 'wallet_cash' ? 0 : Number(req.body?.min_order_amount || 0);
  const maxDiscount = req.body?.max_discount ? Number(req.body.max_discount) : null;
  const expiresDays = Math.max(1, Number(req.body?.expires_days || 14));

  const customer = db.prepare('SELECT id, name FROM customers WHERE id = ?').get(customerId) as
    | { id: number; name: string }
    | undefined;
  if (!customer) {
    res.status(404).json({ error: 'Selected customer not found.' });
    return;
  }
  if (Number.isNaN(discountValue) || discountValue <= 0) {
    res.status(400).json({ error: 'Valid discount value is required.' });
    return;
  }

  const code = `NIMO-VIP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + expiresDays * 24 * 60 * 60 * 1000).toISOString();

  const info = db
    .prepare(`
      INSERT INTO coupons (
        code, title, discount_type, discount_value, min_order_amount, max_discount,
        is_one_time_per_user, is_single_global_use, owner_customer_id, source, is_active, expires_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, 'admin_vip', 1, ?, ?)
    `)
    .run(code, title, discountType, discountValue, minOrder, maxDiscount, customerId, expiresAt, now);

  createNotification(
    customerId,
    `Exclusive One-Time Coupon: ${code}`,
    discountType === 'wallet_cash'
      ? `${title} — redeem ${code} in Account → Wallet to add ${formatInr(discountValue)}!`
      : `${title} — valid once on orders over ${formatInr(minOrder)}.`
  );

  res.status(201).json({ coupon: db.prepare('SELECT * FROM coupons WHERE id = ?').get(Number(info.lastInsertRowid)) });
});

apiRouter.delete('/admin/coupons/:id', requireRole('admin'), (req: Request, res: Response) => {
  db.prepare('DELETE FROM coupons WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

apiRouter.get('/admin/auto-coupons', requireRole('admin'), (_req: Request, res: Response) => {
  const rules = db.prepare('SELECT * FROM auto_coupon_rules ORDER BY id ASC').all() as Record<string, unknown>[];
  res.json({
    rules: rules.map((r) => ({
      ...r,
      is_enabled: Boolean(r.is_enabled),
    })),
  });
});

apiRouter.put('/admin/auto-coupons/:id', requireRole('admin'), (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM auto_coupon_rules WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Auto coupon rule not found.' });
    return;
  }

  const name = typeof req.body?.name === 'string' && req.body.name.trim() ? req.body.name.trim() : String(existing.name);
  const discountType = ['percent', 'flat', 'wallet_cash'].includes(String(req.body?.discount_type))
    ? String(req.body.discount_type)
    : String(existing.discount_type);
  const discountValue =
    req.body?.discount_value != null ? Math.max(1, Number(req.body.discount_value)) : Number(existing.discount_value);
  const minOrderAmount =
    req.body?.min_order_amount != null ? Math.max(0, Number(req.body.min_order_amount)) : Number(existing.min_order_amount);
  const validityDays =
    req.body?.validity_days != null ? Math.max(1, Number(req.body.validity_days)) : Number(existing.validity_days);
  const isEnabled = req.body?.is_enabled !== undefined ? (req.body.is_enabled ? 1 : 0) : Number(existing.is_enabled);

  db.prepare(`
    UPDATE auto_coupon_rules
    SET name = ?, discount_type = ?, discount_value = ?, min_order_amount = ?, validity_days = ?, is_enabled = ?
    WHERE id = ?
  `).run(name, discountType, discountValue, minOrderAmount, validityDays, isEnabled, id);

  const updated = db.prepare('SELECT * FROM auto_coupon_rules WHERE id = ?').get(id) as Record<string, unknown>;
  res.json({ rule: { ...updated, is_enabled: Boolean(updated.is_enabled) } });
});

apiRouter.post('/admin/auto-coupons/:id/run', requireRole('admin'), (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const rule = db.prepare('SELECT * FROM auto_coupon_rules WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!rule) {
    res.status(404).json({ error: 'Auto coupon rule not found.' });
    return;
  }
  if (!rule.is_enabled) {
    res.status(400).json({ error: 'Enable Admin Permission on this rule before running automatic coupon creation.' });
    return;
  }

  const activeCustomers = db
    .prepare('SELECT id FROM customers WHERE is_blocked = 0 ORDER BY id DESC LIMIT 100')
    .all() as { id: number }[];

  if (activeCustomers.length === 0) {
    res.json({ issued_count: 0, codes: [] });
    return;
  }

  const now = new Date().toISOString();
  const sourceTag = `auto_${String(rule.trigger_event)}`;
  const issuedCodes: string[] = [];

  db.transaction(() => {
    for (const c of activeCustomers) {
      const hasUnused = db
        .prepare(`
          SELECT c.id FROM coupons c
          WHERE c.owner_customer_id = ? AND c.source = ? AND c.is_active = 1
            AND NOT EXISTS (SELECT 1 FROM coupon_redemptions cr WHERE cr.coupon_id = c.id)
        `)
        .get(c.id, sourceTag);
      if (hasUnused) continue;
      issuedCodes.push(issueAutoCouponForCustomer(rule, c.id, now));
    }
  })();

  res.json({ issued_count: issuedCodes.length, codes: issuedCodes });
});

apiRouter.get('/admin/orders', requireRole('admin'), (_req: Request, res: Response) => {
  const orders = db
    .prepare(`
      SELECT o.*, c.name as customer_name, c.email as customer_email, c.mobile as customer_mobile,
        d.name as delivery_boy_name, d.mobile as delivery_boy_mobile, d.delivery_boy_code as delivery_boy_code
      FROM orders o
      JOIN customers c ON o.customer_id = c.id
      LEFT JOIN delivery_boys d ON o.delivery_boy_id = d.id
      ORDER BY o.id DESC
    `)
    .all() as Record<string, unknown>[];

  res.json({
    orders: orders.map((o) => ({
      ...o,
      shipping_address: JSON.parse(String(o.shipping_address_json)),
      items: db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(Number(o.id)),
    })),
  });
});

apiRouter.patch('/admin/orders/:id', requireRole('admin'), (req: Request, res: Response) => {
  const orderId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }

  const validStatuses = ['Placed', 'Confirmed', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'];
  const status = validStatuses.includes(String(req.body?.status)) ? String(req.body.status) : String(existing.status);
  const paymentStatus = ['Pending', 'Paid', 'Failed', 'Refunded'].includes(String(req.body?.payment_status))
    ? String(req.body.payment_status)
    : String(existing.payment_status);
  const deliveryBoyId =
    req.body?.delivery_boy_id !== undefined
      ? req.body.delivery_boy_id
        ? Number(req.body.delivery_boy_id)
        : null
      : (existing.delivery_boy_id as number | null);
  const trackingNote =
    typeof req.body?.tracking_note === 'string' && req.body.tracking_note.trim()
      ? req.body.tracking_note.trim()
      : status !== existing.status
      ? `Order status updated to ${status}.`
      : String(existing.tracking_note);

  db.prepare(`
    UPDATE orders SET status = ?, payment_status = ?, delivery_boy_id = ?, tracking_note = ?, updated_at = ?
    WHERE id = ?
  `).run(status, paymentStatus, deliveryBoyId, trackingNote, new Date().toISOString(), orderId);

  if (status !== existing.status) {
    createNotification(Number(existing.customer_id), `Order ${String(existing.order_number)}: ${status}`, trackingNote);
  }

  res.json({ ok: true });
});

apiRouter.get('/admin/returns', requireRole('admin'), (_req: Request, res: Response) => {
  const rows = db
    .prepare(`
      SELECT r.*, c.name as customer_name, c.email as customer_email, c.mobile as customer_mobile
      FROM returns r
      JOIN customers c ON r.customer_id = c.id
      ORDER BY r.id DESC
    `)
    .all();
  res.json({ returns: rows });
});

apiRouter.patch('/admin/returns/:id', requireRole('admin'), (req: Request, res: Response) => {
  const returnId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM returns WHERE id = ?').get(returnId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Return request not found.' });
    return;
  }

  const valid = ['Requested', 'Approved', 'Picked Up', 'Refunded', 'Rejected'];
  const status = valid.includes(String(req.body?.status)) ? String(req.body.status) : String(existing.status);
  const adminNote = typeof req.body?.admin_note === 'string' ? req.body.admin_note.trim() : String(existing.admin_note || '');
  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare('UPDATE returns SET status = ?, admin_note = ?, updated_at = ? WHERE id = ?').run(
      status,
      adminNote,
      now,
      returnId
    );

    if (status === 'Refunded' && existing.status !== 'Refunded') {
      const refundAmount = Number(existing.refund_amount || 0);
      const customerId = Number(existing.customer_id);
      if (refundAmount > 0 && existing.resolution !== 'replacement') {
        db.prepare('UPDATE customers SET wallet_balance = wallet_balance + ? WHERE id = ?').run(
          refundAmount,
          customerId
        );
        db.prepare(
          'INSERT INTO wallet_transactions (customer_id, type, amount, description, reference_id, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(
          customerId,
          'credit',
          refundAmount,
          `Return Refund for Order ${String(existing.order_number)}`,
          String(existing.order_number),
          now
        );
      }
      db.prepare("UPDATE orders SET payment_status = 'Refunded', updated_at = ? WHERE id = ?").run(
        now,
        Number(existing.order_id)
      );
      createNotification(
        customerId,
        `Refund Processed: ${String(existing.order_number)}`,
        `${formatInr(refundAmount)} has been credited to your NIMO Wallet.`
      );
    } else if (status !== existing.status) {
      createNotification(
        Number(existing.customer_id),
        `Return Update (${String(existing.order_number)}): ${status}`,
        adminNote || `Your return request status is now ${status}.`
      );
    }
  })();

  res.json({ ok: true });
});

apiRouter.get('/admin/support', requireRole('admin'), (_req: Request, res: Response) => {
  const tickets = db
    .prepare(`
      SELECT st.*, c.name as customer_name, c.email as customer_email, c.mobile as customer_mobile
      FROM support_tickets st
      JOIN customers c ON st.customer_id = c.id
      ORDER BY st.id DESC
    `)
    .all();
  res.json({ tickets });
});

apiRouter.patch('/admin/support/:id', requireRole('admin'), (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Support ticket not found.' });
    return;
  }
  const status = ['Open', 'In Progress', 'Resolved'].includes(String(req.body?.status))
    ? String(req.body.status)
    : String(existing.status);
  const reply = typeof req.body?.admin_reply === 'string' ? req.body.admin_reply.trim() : String(existing.admin_reply);
  const now = new Date().toISOString();

  db.prepare('UPDATE support_tickets SET status = ?, admin_reply = ?, updated_at = ? WHERE id = ?').run(
    status,
    reply,
    now,
    id
  );
  if (reply) {
    createNotification(Number(existing.customer_id), `Support Update: ${String(existing.subject)}`, reply);
  }
  res.json({ ok: true });
});

apiRouter.get('/admin/reviews', requireRole('admin'), (_req: Request, res: Response) => {
  const reviews = db
    .prepare(`
      SELECT r.*, p.name as product_name
      FROM reviews r
      JOIN products p ON r.product_id = p.id
      ORDER BY r.id DESC
    `)
    .all();
  res.json({ reviews });
});

apiRouter.delete('/admin/reviews/:id', requireRole('admin'), (req: Request, res: Response) => {
  db.prepare('DELETE FROM reviews WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

apiRouter.post('/admin/notifications/broadcast', requireRole('admin'), (req: Request, res: Response) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const customerId = req.body?.customer_id ? Number(req.body.customer_id) : null;

  if (!title || !message) {
    res.status(400).json({ error: 'Notification title and message are required.' });
    return;
  }

  if (customerId) {
    createNotification(customerId, title, message);
  } else {
    const customers = db.prepare('SELECT id FROM customers').all() as { id: number }[];
    for (const c of customers) createNotification(c.id, title, message);
  }
  res.json({ ok: true });
});

apiRouter.get('/admin/lucky-wheel', requireRole('admin'), (_req: Request, res: Response) => {
  const segments = db.prepare('SELECT * FROM lucky_wheel_segments ORDER BY id ASC').all();
  res.json({ segments });
});

apiRouter.put('/admin/lucky-wheel/:id', requireRole('admin'), (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const label = typeof req.body?.label === 'string' ? req.body.label.trim() : '';
  const discountType = ['flat', 'percent', 'wallet_cash'].includes(String(req.body?.discount_type))
    ? String(req.body.discount_type)
    : 'percent';
  const discountValue = Number(req.body?.discount_value || 10);
  const minOrder = discountType === 'wallet_cash' ? 0 : Number(req.body?.min_order_amount || 799);
  const weight = Math.max(1, Number(req.body?.weight || 10));
  const isActive = req.body?.is_active !== false ? 1 : 0;

  if (!label) {
    res.status(400).json({ error: 'Segment label is required.' });
    return;
  }

  db.prepare(`
    UPDATE lucky_wheel_segments
    SET label = ?, discount_type = ?, discount_value = ?, min_order_amount = ?, weight = ?, is_active = ?
    WHERE id = ?
  `).run(label, discountType, discountValue, minOrder, weight, isActive, id);

  res.json({ ok: true });
});

apiRouter.get('/admin/customers', requireRole('admin'), (_req: Request, res: Response) => {
  const customers = db
    .prepare(`
      SELECT c.*,
        (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id) as orders_count,
        COALESCE((SELECT SUM(o.total_amount) FROM orders o WHERE o.customer_id = c.id AND o.status != 'Cancelled'), 0) as total_spent
      FROM customers c
      ORDER BY c.id DESC
    `)
    .all() as Record<string, unknown>[];

  res.json({
    customers: customers.map((c) => ({
      ...sanitizeCustomer(c),
      orders_count: Number(c.orders_count || 0),
      total_spent: Number(Number(c.total_spent || 0).toFixed(2)),
    })),
  });
});

apiRouter.patch('/admin/customers/:id', requireRole('admin'), (req: Request, res: Response) => {
  const customerId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Customer not found.' });
    return;
  }

  const tier = ['Standard', 'Silver', 'Gold', 'Obsidian'].includes(String(req.body?.membership_tier))
    ? String(req.body.membership_tier)
    : String(existing.membership_tier);
  const discountPct =
    req.body?.membership_discount_pct != null
      ? Math.max(0, Math.min(50, Number(req.body.membership_discount_pct)))
      : Number(existing.membership_discount_pct);
  const membershipActive =
    req.body?.membership_active !== undefined ? (req.body.membership_active ? 1 : 0) : Number(existing.membership_active);
  const rewardPoints =
    req.body?.reward_points != null ? Math.max(0, Number(req.body.reward_points)) : Number(existing.reward_points);
  const isBlocked = req.body?.is_blocked !== undefined ? (req.body.is_blocked ? 1 : 0) : Number(existing.is_blocked);

  db.prepare(`
    UPDATE customers SET membership_tier = ?, membership_discount_pct = ?, membership_active = ?, reward_points = ?, is_blocked = ?
    WHERE id = ?
  `).run(tier, discountPct, membershipActive, rewardPoints, isBlocked, customerId);

  if (tier !== existing.membership_tier || discountPct !== existing.membership_discount_pct) {
    createNotification(
      customerId,
      `Membership Updated: ${tier}`,
      `Your NIMO FASHION membership card now provides ${discountPct}% instant member discount.`
    );
  }

  const updated = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId) as Record<string, unknown>;
  res.json({ customer: sanitizeCustomer(updated) });
});

apiRouter.get('/admin/delivery-boys', requireRole('admin'), (_req: Request, res: Response) => {
  const boys = db
    .prepare(`
      SELECT id, name, email, mobile, vehicle_info, is_active, delivery_boy_code, customer_id, created_at,
        (SELECT COUNT(*) FROM orders o WHERE o.delivery_boy_id = delivery_boys.id AND o.status != 'Delivered' AND o.status != 'Cancelled') as active_orders
      FROM delivery_boys
      ORDER BY id DESC
    `)
    .all() as Record<string, unknown>[];

  res.json({
    delivery_boys: boys.map((b) => ({
      ...b,
      is_active: Boolean(b.is_active),
      active_orders: Number(b.active_orders || 0),
    })),
  });
});

apiRouter.get('/admin/delivery-applications', requireRole('admin'), (_req: Request, res: Response) => {
  const rows = db
    .prepare(`
      SELECT da.*, c.customer_code, c.name as account_name, c.email as account_email, c.mobile as account_mobile
      FROM delivery_applications da
      JOIN customers c ON da.customer_id = c.id
      ORDER BY CASE WHEN da.status = 'PENDING' THEN 0 WHEN da.status = 'APPROVED' THEN 1 ELSE 2 END ASC, da.id DESC
    `)
    .all();
  res.json({ applications: rows });
});

apiRouter.post('/admin/delivery-applications/:id/approve', requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  const appId = Number(req.params.id);
  if (req.body?.delivery_boy_code !== undefined || req.body?.delivery_boy_id !== undefined) {
    res.status(400).json({
      error: 'Delivery Boy ID cannot be manually supplied or edited. It is automatically generated on approval.',
    });
    return;
  }

  const adminActor = req.auth!.email || 'admin';
  const now = new Date().toISOString();

  try {
    const result = db.transaction(() => {
      const app = db
        .prepare('SELECT * FROM delivery_applications WHERE id = ?')
        .get(appId) as Record<string, unknown> | undefined;
      if (!app) {
        const e = new Error('Delivery application not found.');
        (e as Error & { status?: number }).status = 404;
        throw e;
      }
      if (String(app.status) !== 'PENDING') {
        const e = new Error(`Application is already ${String(app.status)} and cannot be re-approved.`);
        (e as Error & { status?: number }).status = 409;
        throw e;
      }

      const customerId = Number(app.customer_id);
      const cust = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId) as
        | Record<string, unknown>
        | undefined;
      if (!cust) {
        const e = new Error('Linked customer account not found.');
        (e as Error & { status?: number }).status = 404;
        throw e;
      }
      if (cust.delivery_approved || cust.delivery_boy_code) {
        const e = new Error('This customer account already has a permanent Delivery Boy ID.');
        (e as Error & { status?: number }).status = 409;
        throw e;
      }

      // Atomic counter increment guarantees zero duplicate IDs even under concurrent approvals
      db.prepare("INSERT OR IGNORE INTO counters (name, value) VALUES ('delivery_boy_id', 0)").run();
      const seqRow = db
        .prepare("UPDATE counters SET value = value + 1 WHERE name = 'delivery_boy_id' RETURNING value")
        .get() as { value: number };
      const deliveryBoyCode = `NIMO-DB-${String(seqRow.value).padStart(6, '0')}`;

      const candidateEmail = cust.email ? String(cust.email) : app.email ? String(app.email) : '';
      const emailTaken = candidateEmail
        ? db.prepare('SELECT id FROM delivery_boys WHERE email = ?').get(candidateEmail)
        : true;
      const finalEmail =
        candidateEmail && !emailTaken
          ? candidateEmail
          : `${deliveryBoyCode.toLowerCase()}@delivery.nimofashion.com`;

      const candidateMobile = cust.mobile ? String(cust.mobile) : String(app.mobile);
      const mobileTaken = candidateMobile
        ? db.prepare('SELECT id FROM delivery_boys WHERE mobile = ?').get(candidateMobile)
        : true;
      const finalMobile = candidateMobile && !mobileTaken ? candidateMobile : deliveryBoyCode;

      const vehicleDisplay = [String(app.vehicle_type || '').trim(), String(app.vehicle_info || '').trim()]
        .filter(Boolean)
        .join(' · ');

      const boyInfo = db
        .prepare(`
          INSERT INTO delivery_boys (
            name, email, mobile, password_hash, vehicle_info, is_active, delivery_boy_code, customer_id, created_at
          ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)
        `)
        .run(
          String(app.full_name || cust.name),
          finalEmail,
          finalMobile,
          String(cust.password_hash),
          vehicleDisplay,
          deliveryBoyCode,
          customerId,
          now
        );
      const deliveryBoyId = Number(boyInfo.lastInsertRowid);

      db.prepare(`
        UPDATE delivery_applications
        SET status = 'APPROVED', delivery_boy_code = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
        WHERE id = ?
      `).run(deliveryBoyCode, adminActor, now, now, appId);

      db.prepare(`
        UPDATE customers
        SET delivery_approved = 1, delivery_boy_code = ?, delivery_boy_id = ?
        WHERE id = ?
      `).run(deliveryBoyCode, deliveryBoyId, customerId);

      const customerCode = cust.customer_code
        ? String(cust.customer_code)
        : `CUST-${String(customerId).padStart(5, '0')}`;

      createNotification(
        customerId,
        `Delivery Partner Approved: ${deliveryBoyCode}`,
        `Your Delivery Boy application (${customerCode}) is APPROVED! Your permanent Delivery Boy ID is ${deliveryBoyCode}. Open Delivery App anytime using your existing customer login.`
      );

      const updatedApp = db.prepare('SELECT * FROM delivery_applications WHERE id = ?').get(appId);
      return { application: updatedApp, delivery_boy_code: deliveryBoyCode, customer_code: customerCode };
    })();

    res.json(result);
  } catch (err: unknown) {
    const status = (err as Error & { status?: number })?.status || 500;
    res.status(status).json({ error: err instanceof Error ? err.message : 'Unable to approve application.' });
  }
});

apiRouter.post('/admin/delivery-applications/:id/reject', requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  const appId = Number(req.params.id);
  const reason =
    typeof req.body?.rejection_reason === 'string' && req.body.rejection_reason.trim()
      ? req.body.rejection_reason.trim()
      : 'Application did not meet delivery onboarding requirements.';

  const existing = db.prepare('SELECT * FROM delivery_applications WHERE id = ?').get(appId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Delivery application not found.' });
    return;
  }
  if (String(existing.status) !== 'PENDING') {
    res.status(409).json({ error: `Application is already ${String(existing.status)}.` });
    return;
  }

  const now = new Date().toISOString();
  const adminActor = req.auth!.email || 'admin';
  db.transaction(() => {
    db.prepare(`
      UPDATE delivery_applications
      SET status = 'REJECTED', rejection_reason = ?, delivery_boy_code = NULL,
          reviewed_by = ?, reviewed_at = ?, updated_at = ?
      WHERE id = ?
    `).run(reason, adminActor, now, now, appId);

    createNotification(
      Number(existing.customer_id),
      'Delivery Application Update: REJECTED',
      `Your Delivery Boy application was not approved. Reason: ${reason}`
    );
  })();

  res.json({ application: db.prepare('SELECT * FROM delivery_applications WHERE id = ?').get(appId) });
});

apiRouter.post('/admin/delivery-boys', requireRole('admin'), (req: Request, res: Response) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = normalizeEmail(req.body?.email);
  const mobile = normalizeMobile(req.body?.mobile);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const vehicleInfo = typeof req.body?.vehicle_info === 'string' ? req.body.vehicle_info.trim() : '';

  if (!name || !email || !mobile || password.length < 6) {
    res.status(400).json({ error: 'Name, valid email, mobile number, and 6+ character password are required.' });
    return;
  }

  try {
    const info = db
      .prepare(`
        INSERT INTO delivery_boys (name, email, mobile, password_hash, vehicle_info, is_active, created_at)
        VALUES (?, ?, ?, ?, ?, 1, ?)
      `)
      .run(name, email, mobile, hashPassword(password), vehicleInfo, new Date().toISOString());

    const boy = db
      .prepare('SELECT id, name, email, mobile, vehicle_info, is_active, delivery_boy_code, customer_id, created_at FROM delivery_boys WHERE id = ?')
      .get(Number(info.lastInsertRowid)) as Record<string, unknown>;
    res.status(201).json({ delivery_boy: { ...boy, is_active: Boolean(boy.is_active), active_orders: 0 } });
  } catch {
    res.status(409).json({ error: 'A delivery partner with this email or mobile already exists.' });
  }
});

apiRouter.patch('/admin/delivery-boys/:id', requireRole('admin'), (req: Request, res: Response) => {
  if (req.body?.delivery_boy_code !== undefined) {
    res.status(400).json({ error: 'Delivery Boy ID cannot be modified manually.' });
    return;
  }
  db.prepare('UPDATE delivery_boys SET is_active = ? WHERE id = ?').run(req.body?.is_active ? 1 : 0, Number(req.params.id));
  res.json({ ok: true });
});

apiRouter.delete('/admin/delivery-boys/:id', requireRole('admin'), (req: Request, res: Response) => {
  const id = Number(req.params.id);
  db.transaction(() => {
    const boy = db.prepare('SELECT customer_id FROM delivery_boys WHERE id = ?').get(id) as
      | { customer_id: number | null }
      | undefined;
    db.prepare('UPDATE orders SET delivery_boy_id = NULL WHERE delivery_boy_id = ?').run(id);
    if (boy?.customer_id) {
      db.prepare('UPDATE customers SET delivery_approved = 0, delivery_boy_id = NULL WHERE id = ?').run(boy.customer_id);
    }
    db.prepare('DELETE FROM delivery_boys WHERE id = ?').run(id);
  })();
  res.json({ ok: true });
});

apiRouter.get('/admin/membership-plans', requireRole('admin'), (_req: Request, res: Response) => {
  const plans = db.prepare('SELECT * FROM membership_plans ORDER BY sort_order ASC, price ASC, id ASC').all() as Record<
    string,
    unknown
  >[];
  res.json({ plans: plans.map((p) => ({ ...p, is_active: Boolean(p.is_active) })) });
});

apiRouter.post('/admin/membership-plans', requireRole('admin'), (req: Request, res: Response) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const price = Number(req.body?.price || 0);
  const discountPct = Math.max(0, Math.min(75, Number(req.body?.discount_pct || 5)));
  const validityDays = Math.max(1, Number(req.body?.validity_days || 365));
  const maxUses = Math.max(1, Number(req.body?.max_uses || 100));
  const shippingPerk = typeof req.body?.shipping_perk === 'string' ? req.body.shipping_perk.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';

  if (!name) {
    res.status(400).json({ error: 'Plan name is required.' });
    return;
  }
  if (Number.isNaN(price) || price < 151) {
    res.status(400).json({ error: 'Minimum membership plan price is ₹151. Free membership plans are disabled.' });
    return;
  }

  const slug = slugify(name);
  try {
    const info = db
      .prepare(`
        INSERT INTO membership_plans (name, slug, price, discount_pct, validity_days, max_uses, shipping_perk, description, is_active, sort_order, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 10, ?)
      `)
      .run(name, slug, price, discountPct, validityDays, maxUses, shippingPerk, description, new Date().toISOString());
    const created = db.prepare('SELECT * FROM membership_plans WHERE id = ?').get(Number(info.lastInsertRowid)) as Record<
      string,
      unknown
    >;
    res.status(201).json({ plan: { ...created, is_active: Boolean(created.is_active) } });
  } catch {
    res.status(409).json({ error: 'A membership plan with this name already exists.' });
  }
});

apiRouter.put('/admin/membership-plans/:id', requireRole('admin'), (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM membership_plans WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Membership plan not found.' });
    return;
  }

  const name = typeof req.body?.name === 'string' && req.body.name.trim() ? req.body.name.trim() : String(existing.name);
  const price = req.body?.price != null ? Number(req.body.price) : Number(existing.price);
  if (Number.isNaN(price) || price < 151) {
    res.status(400).json({ error: 'Minimum membership plan price is ₹151. Free membership plans are disabled.' });
    return;
  }

  const discountPct =
    req.body?.discount_pct != null
      ? Math.max(0, Math.min(75, Number(req.body.discount_pct)))
      : Number(existing.discount_pct);
  const validityDays =
    req.body?.validity_days != null ? Math.max(1, Number(req.body.validity_days)) : Number(existing.validity_days);
  const maxUses = req.body?.max_uses != null ? Math.max(1, Number(req.body.max_uses)) : Number(existing.max_uses);
  const shippingPerk =
    typeof req.body?.shipping_perk === 'string' ? req.body.shipping_perk.trim() : String(existing.shipping_perk);
  const description =
    typeof req.body?.description === 'string' ? req.body.description.trim() : String(existing.description);
  const isActive = req.body?.is_active !== undefined ? (req.body.is_active ? 1 : 0) : Number(existing.is_active);

  db.prepare(`
    UPDATE membership_plans
    SET name = ?, price = ?, discount_pct = ?, validity_days = ?, max_uses = ?, shipping_perk = ?, description = ?, is_active = ?
    WHERE id = ?
  `).run(name, price, discountPct, validityDays, maxUses, shippingPerk, description, isActive, id);

  const updated = db.prepare('SELECT * FROM membership_plans WHERE id = ?').get(id) as Record<string, unknown>;
  res.json({ plan: { ...updated, is_active: Boolean(updated.is_active) } });
});

apiRouter.delete('/admin/membership-plans/:id', requireRole('admin'), (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const refs = (db.prepare('SELECT COUNT(*) as c FROM membership_purchases WHERE plan_id = ?').get(id) as { c: number }).c;
  if (refs > 0) {
    db.prepare('UPDATE membership_plans SET is_active = 0 WHERE id = ?').run(id);
  } else {
    db.prepare('DELETE FROM membership_plans WHERE id = ?').run(id);
  }
  res.json({ ok: true });
});

apiRouter.get('/admin/payments', requireRole('admin'), (_req: Request, res: Response) => {
  const txns = db
    .prepare(`
      SELECT pt.*, c.name as customer_name, c.email as customer_email, c.mobile as customer_mobile
      FROM payment_transactions pt
      JOIN customers c ON pt.customer_id = c.id
      ORDER BY pt.id DESC
      LIMIT 100
    `)
    .all();
  res.json({ transactions: txns });
});

apiRouter.post('/admin/payments/:txnId/verify', requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  const txnId = String(req.params.txnId || '').trim();
  const action = req.body?.action === 'fail' ? 'fail' : 'approve';
  const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';

  const txn = db.prepare('SELECT * FROM payment_transactions WHERE txn_id = ?').get(txnId) as
    | Record<string, unknown>
    | undefined;
  if (!txn) {
    res.status(404).json({ error: 'Transaction not found.' });
    return;
  }

  const adminActor = req.auth!.email || 'admin';
  if (action === 'approve') {
    finalizeVerifiedTransaction(
      txn,
      `admin:${adminActor}`,
      String(txn.gateway_payment_id || `ADM-${crypto.randomBytes(3).toString('hex').toUpperCase()}`),
      note || 'Verified by Admin Payment Desk'
    );
  } else {
    markTransactionFailed(txn, note || 'Payment could not be reconciled by Admin.', `admin:${adminActor}`);
  }

  const updated = db.prepare('SELECT * FROM payment_transactions WHERE id = ?').get(Number(txn.id));
  res.json({ transaction: updated });
});

apiRouter.get('/admin/settings', requireRole('admin'), (_req: Request, res: Response) => {
  const s = getSiteSettingsMap();
  res.json({
    settings: {
      store_name: s.store_name,
      app_logo_url: s.app_logo_url || '',
      support_email: s.support_email,
      support_phone: s.support_phone,
      free_shipping_threshold: Number(s.free_shipping_threshold || 999),
      standard_shipping_fee: Number(s.standard_shipping_fee || 79),
      upi_merchant_vpa: s.upi_merchant_vpa,
      upi_merchant_name: s.upi_merchant_name,
      upi_qr_image_url:
        s.upi_qr_image_url || '/assets/aistudio/Screenshot_2026-12-03-20-05-25-419_com.phonepe.app-edit_d3e23532.jpg',
      allow_customer_reels: s.allow_customer_reels !== 'false',
    },
  });
});

apiRouter.put('/admin/settings', requireRole('admin'), (req: Request, res: Response) => {
  const now = new Date().toISOString();
  const upsert = db.prepare(
    'INSERT INTO site_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
  );
  if (req.body?.app_logo_url && typeof req.body.app_logo_url === 'string' && req.body.app_logo_url.trim()) {
    if (!isValidUrlOrLocalImage(req.body.app_logo_url.trim())) {
      res.status(400).json({ error: 'App logo URL must be a valid HTTP(S) URL or uploaded image.' });
      return;
    }
  }

  const allowedKeys = [
    'store_name',
    'app_logo_url',
    'support_email',
    'support_phone',
    'free_shipping_threshold',
    'standard_shipping_fee',
    'upi_merchant_vpa',
    'upi_merchant_name',
    'upi_qr_image_url',
    'allow_customer_reels',
  ];
  for (const key of allowedKeys) {
    if (req.body?.[key] !== undefined) {
      upsert.run(key, String(req.body[key]).trim(), now);
    }
  }
  const s = getSiteSettingsMap();
  res.json({
    settings: {
      store_name: s.store_name,
      app_logo_url: s.app_logo_url || '',
      support_email: s.support_email,
      support_phone: s.support_phone,
      free_shipping_threshold: Number(s.free_shipping_threshold || 999),
      standard_shipping_fee: Number(s.standard_shipping_fee || 79),
      upi_merchant_vpa: s.upi_merchant_vpa,
      upi_merchant_name: s.upi_merchant_name,
      upi_qr_image_url:
        s.upi_qr_image_url || '/assets/aistudio/Screenshot_2026-12-03-20-05-25-419_com.phonepe.app-edit_d3e23532.jpg',
      allow_customer_reels: s.allow_customer_reels !== 'false',
    },
  });
});

apiRouter.get('/admin/reels', requireRole('admin'), (_req: Request, res: Response) => {
  const reels = db
    .prepare(`
      SELECT r.*, c.name as uploader_name, c.email as uploader_email, p.name as product_name
      FROM reels r
      LEFT JOIN customers c ON r.customer_id = c.id
      LEFT JOIN products p ON r.product_id = p.id
      ORDER BY CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END ASC, r.id DESC
    `)
    .all();
  res.json({ reels });
});

apiRouter.post('/admin/reels', requireRole('admin'), (req: Request, res: Response) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const caption = typeof req.body?.caption === 'string' ? req.body.caption.trim() : '';
  const mediaUrl = typeof req.body?.media_url === 'string' ? req.body.media_url.trim() : '';
  const productId = req.body?.product_id ? Number(req.body.product_id) : null;

  if (!title || !caption || !isValidUrlOrLocalImage(mediaUrl)) {
    res.status(400).json({ error: 'Title, caption, and valid media URL are required.' });
    return;
  }

  const mediaType = /\.(mp4|webm|mov)(\?.*)?$/i.test(mediaUrl) ? 'video' : 'image';
  const info = db
    .prepare(`
      INSERT INTO reels (title, caption, media_url, media_type, product_id, status, likes_count, shares_count, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, 'approved', 0, 0, 1, ?)
    `)
    .run(title, caption, mediaUrl, mediaType, productId, new Date().toISOString());

  res.status(201).json({ reel: db.prepare('SELECT * FROM reels WHERE id = ?').get(Number(info.lastInsertRowid)) });
});

apiRouter.patch('/admin/reels/:id/moderate', requireRole('admin'), (req: Request, res: Response) => {
  const reelId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM reels WHERE id = ?').get(reelId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Reel not found.' });
    return;
  }
  const status = req.body?.status === 'rejected' ? 'rejected' : 'approved';
  const reason = typeof req.body?.rejection_reason === 'string' ? req.body.rejection_reason.trim() : '';

  db.prepare('UPDATE reels SET status = ?, rejection_reason = ? WHERE id = ?').run(status, reason, reelId);

  if (existing.customer_id) {
    createNotification(
      Number(existing.customer_id),
      status === 'approved' ? 'Your Reel Is Live!' : 'Reel Submission Update',
      status === 'approved'
        ? `Your video "${String(existing.title)}" was approved and is now live in NIMO Reels.`
        : `Your video "${String(existing.title)}" was not approved.${reason ? ` Reason: ${reason}` : ''}`
    );
  }
  res.json({ ok: true });
});

apiRouter.delete('/admin/reels/:id', requireRole('admin'), (req: Request, res: Response) => {
  db.prepare('DELETE FROM reels WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// ============================================================================
// Delivery Boy Portal APIs
// ============================================================================

apiRouter.post('/delivery/login', (req: Request, res: Response) => {
  const identifierRaw = typeof req.body?.identifier === 'string' ? req.body.identifier.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!identifierRaw || !password) {
    res.status(400).json({ error: 'Email or mobile number and password are required.' });
    return;
  }

  const email = normalizeEmail(identifierRaw);
  const mobile = !email ? normalizeMobile(identifierRaw) : null;
  if (!email && !mobile) {
    res.status(400).json({ error: 'Enter a valid email or mobile number.' });
    return;
  }

  const boy = db
    .prepare(email ? 'SELECT * FROM delivery_boys WHERE email = ?' : 'SELECT * FROM delivery_boys WHERE mobile = ?')
    .get(email || mobile) as Record<string, unknown> | undefined;

  if (!boy || !verifyPassword(password, String(boy.password_hash))) {
    res.status(401).json({ error: 'Invalid delivery partner credentials.' });
    return;
  }

  if (!boy.is_active) {
    res.status(403).json({ error: 'Your delivery partner account is inactive. Contact the store admin.' });
    return;
  }

  const boyId = Number(boy.id);
  const token = signToken({ sub: boyId, role: 'delivery', email: String(boy.email) });
  res.json({
    token,
    role: 'delivery',
    user: {
      id: boyId,
      name: String(boy.name),
      email: String(boy.email),
      mobile: String(boy.mobile),
      vehicle_info: String(boy.vehicle_info),
      delivery_boy_code: boy.delivery_boy_code ? String(boy.delivery_boy_code) : null,
      customer_id: boy.customer_id != null ? Number(boy.customer_id) : null,
    },
  });
});

function resolveDeliveryActor(auth: NonNullable<AuthenticatedRequest['auth']>) {
  if (auth.role === 'delivery') {
    const boy = db
      .prepare('SELECT id, name, mobile, vehicle_info, is_active, delivery_boy_code, customer_id FROM delivery_boys WHERE id = ?')
      .get(auth.sub) as Record<string, unknown> | undefined;
    if (!boy || !boy.is_active) return null;
    return {
      deliveryBoyId: Number(boy.id),
      deliveryBoyCode: boy.delivery_boy_code ? String(boy.delivery_boy_code) : null,
    };
  }
  if (auth.role === 'customer') {
    const row = db
      .prepare(`
        SELECT c.delivery_approved, c.delivery_boy_id, c.delivery_boy_code, db_boy.is_active
        FROM customers c
        LEFT JOIN delivery_boys db_boy ON c.delivery_boy_id = db_boy.id
        WHERE c.id = ?
      `)
      .get(auth.sub) as Record<string, unknown> | undefined;
    if (!row || !row.delivery_approved || !row.delivery_boy_id || !row.is_active) {
      return null;
    }
    return {
      deliveryBoyId: Number(row.delivery_boy_id),
      deliveryBoyCode: row.delivery_boy_code ? String(row.delivery_boy_code) : null,
    };
  }
  return null;
}

apiRouter.get('/delivery/orders', requireRole('delivery', 'customer'), (req: AuthenticatedRequest, res: Response) => {
  const actor = resolveDeliveryActor(req.auth!);
  if (!actor) {
    res.status(403).json({
      error: 'Delivery Boy permissions are not active on this account. Apply inside Customer Account and await Admin approval.',
    });
    return;
  }

  const orders = db
    .prepare(`
      SELECT o.*, c.name as customer_name, c.mobile as customer_mobile
      FROM orders o
      JOIN customers c ON o.customer_id = c.id
      WHERE o.delivery_boy_id = ?
      ORDER BY CASE WHEN o.status = 'Delivered' THEN 1 ELSE 0 END ASC, o.id DESC
    `)
    .all(actor.deliveryBoyId) as Record<string, unknown>[];

  res.json({
    delivery_boy_code: actor.deliveryBoyCode,
    orders: orders.map((o) => ({
      ...o,
      shipping_address: JSON.parse(String(o.shipping_address_json)),
      items: db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(Number(o.id)),
    })),
  });
});

apiRouter.patch('/delivery/orders/:id', requireRole('delivery', 'customer'), (req: AuthenticatedRequest, res: Response) => {
  const actor = resolveDeliveryActor(req.auth!);
  if (!actor) {
    res.status(403).json({ error: 'Delivery Boy permissions are not active on this account.' });
    return;
  }

  const orderId = Number(req.params.id);
  const order = db
    .prepare('SELECT * FROM orders WHERE id = ? AND delivery_boy_id = ?')
    .get(orderId, actor.deliveryBoyId) as Record<string, unknown> | undefined;

  if (!order) {
    res.status(404).json({ error: 'Assigned order not found.' });
    return;
  }

  const allowedStatuses = ['Packed', 'Shipped', 'Out for Delivery', 'Delivered'];
  const nextStatus = allowedStatuses.includes(String(req.body?.status))
    ? String(req.body.status)
    : String(order.status);
  const note =
    typeof req.body?.tracking_note === 'string' && req.body.tracking_note.trim()
      ? req.body.tracking_note.trim()
      : `Delivery status updated to ${nextStatus}.`;
  const nextPaymentStatus =
    nextStatus === 'Delivered' && order.payment_method === 'COD' ? 'Paid' : String(order.payment_status);

  db.prepare(`
    UPDATE orders SET status = ?, payment_status = ?, tracking_note = ?, updated_at = ?
    WHERE id = ?
  `).run(nextStatus, nextPaymentStatus, note, new Date().toISOString(), orderId);

  createNotification(Number(order.customer_id), `Delivery Update: ${String(order.order_number)}`, note);
  res.json({ ok: true });
});
