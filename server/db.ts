import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'nimo_fashion.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_code TEXT,
      name TEXT NOT NULL,
      email TEXT UNIQUE COLLATE NOCASE,
      mobile TEXT UNIQUE,
      password_hash TEXT NOT NULL,
      membership_tier TEXT NOT NULL DEFAULT 'Standard',
      membership_card_number TEXT UNIQUE,
      membership_discount_pct INTEGER NOT NULL DEFAULT 0,
      membership_active INTEGER NOT NULL DEFAULT 0,
      reward_points INTEGER NOT NULL DEFAULT 0,
      wallet_balance REAL NOT NULL DEFAULT 0,
      delivery_boy_code TEXT,
      delivery_approved INTEGER NOT NULL DEFAULT 0,
      delivery_boy_id INTEGER,
      is_blocked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      CHECK (email IS NOT NULL OR mobile IS NOT NULL)
    );

    CREATE TABLE IF NOT EXISTS delivery_boys (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      mobile TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      vehicle_info TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      brand TEXT NOT NULL DEFAULT 'NIMO Studio',
      category_id INTEGER NOT NULL REFERENCES categories(id),
      description TEXT NOT NULL,
      price REAL NOT NULL,
      compare_at_price REAL,
      stock INTEGER NOT NULL DEFAULT 0,
      sizes_json TEXT NOT NULL,
      colors_json TEXT NOT NULL,
      image_url TEXT NOT NULL,
      gallery_json TEXT NOT NULL DEFAULT '[]',
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_new_arrival INTEGER NOT NULL DEFAULT 0,
      is_trending INTEGER NOT NULL DEFAULT 0,
      is_best_seller INTEGER NOT NULL DEFAULT 0,
      views_count INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      customer_name TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS addresses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      label TEXT NOT NULL DEFAULT 'Home',
      full_name TEXT NOT NULL,
      mobile TEXT NOT NULL,
      line1 TEXT NOT NULL,
      line2 TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL,
      state TEXT NOT NULL,
      postal_code TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      size TEXT NOT NULL,
      color TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      UNIQUE(customer_id, product_id, size, color)
    );

    CREATE TABLE IF NOT EXISTS wishlist_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      UNIQUE(customer_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS recently_viewed (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      viewed_at TEXT NOT NULL,
      UNIQUE(customer_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS search_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      query TEXT NOT NULL,
      searched_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS offers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      badge_text TEXT NOT NULL DEFAULT '',
      discount_pct INTEGER NOT NULL DEFAULT 0,
      category_slug TEXT NOT NULL DEFAULT '',
      banner_image TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS coupons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE COLLATE NOCASE,
      title TEXT NOT NULL,
      discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'flat', 'wallet_cash')),
      discount_value REAL NOT NULL,
      min_order_amount REAL NOT NULL DEFAULT 0,
      max_discount REAL,
      is_one_time_per_user INTEGER NOT NULL DEFAULT 1,
      is_single_global_use INTEGER NOT NULL DEFAULT 0,
      owner_customer_id INTEGER REFERENCES customers(id),
      source TEXT NOT NULL DEFAULT 'admin',
      is_active INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS coupon_redemptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      coupon_id INTEGER NOT NULL REFERENCES coupons(id) ON DELETE CASCADE,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      order_id INTEGER,
      redeemed_at TEXT NOT NULL,
      UNIQUE(coupon_id, customer_id)
    );

    CREATE TABLE IF NOT EXISTS lucky_wheel_segments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      label TEXT NOT NULL,
      discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'flat', 'wallet_cash')),
      discount_value REAL NOT NULL,
      min_order_amount REAL NOT NULL DEFAULT 799,
      max_discount REAL NOT NULL DEFAULT 800,
      weight INTEGER NOT NULL DEFAULT 15,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS lucky_wheel_spins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      prize_label TEXT NOT NULL,
      coupon_code TEXT,
      spun_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      customer_id INTEGER NOT NULL REFERENCES customers(id),
      delivery_boy_id INTEGER REFERENCES delivery_boys(id),
      status TEXT NOT NULL DEFAULT 'Placed',
      payment_method TEXT NOT NULL CHECK (payment_method IN ('COD', 'ONLINE', 'WALLET')),
      payment_status TEXT NOT NULL DEFAULT 'Pending',
      payment_reference TEXT NOT NULL DEFAULT '',
      subtotal REAL NOT NULL,
      membership_discount REAL NOT NULL DEFAULT 0,
      coupon_code TEXT NOT NULL DEFAULT '',
      coupon_discount REAL NOT NULL DEFAULT 0,
      wallet_used REAL NOT NULL DEFAULT 0,
      shipping_fee REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL,
      shipping_address_json TEXT NOT NULL,
      estimated_delivery_date TEXT NOT NULL DEFAULT '',
      tracking_note TEXT NOT NULL DEFAULT 'Order received and awaiting confirmation.',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      product_name TEXT NOT NULL,
      product_image TEXT NOT NULL,
      size TEXT NOT NULL,
      color TEXT NOT NULL,
      unit_price REAL NOT NULL,
      quantity INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS returns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      order_number TEXT NOT NULL,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      resolution TEXT NOT NULL CHECK (resolution IN ('refund_wallet', 'refund_original', 'replacement')),
      status TEXT NOT NULL DEFAULT 'Requested',
      refund_amount REAL NOT NULL DEFAULT 0,
      admin_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wallet_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK (type IN ('credit', 'debit')),
      amount REAL NOT NULL,
      description TEXT NOT NULL,
      reference_id TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      subject TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Order Issue',
      order_number TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Open',
      admin_reply TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      caption TEXT NOT NULL,
      media_url TEXT NOT NULL,
      product_id INTEGER REFERENCES products(id),
      likes_count INTEGER NOT NULL DEFAULT 0,
      shares_count INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reel_likes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reel_id INTEGER NOT NULL REFERENCES reels(id) ON DELETE CASCADE,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      UNIQUE(reel_id, customer_id)
    );

    CREATE TABLE IF NOT EXISTS product_likes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      UNIQUE(product_id, customer_id)
    );

    CREATE TABLE IF NOT EXISTS membership_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      price REAL NOT NULL DEFAULT 0,
      discount_pct INTEGER NOT NULL DEFAULT 0,
      validity_days INTEGER NOT NULL DEFAULT 365,
      max_uses INTEGER NOT NULL DEFAULT 100,
      shipping_perk TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS membership_purchases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      purchase_number TEXT NOT NULL UNIQUE,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      plan_id INTEGER NOT NULL REFERENCES membership_plans(id),
      plan_name TEXT NOT NULL,
      amount REAL NOT NULL,
      discount_pct INTEGER NOT NULL,
      validity_days INTEGER NOT NULL,
      max_uses INTEGER NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'Pending',
      payment_txn_id TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      txn_id TEXT NOT NULL UNIQUE,
      reference_type TEXT NOT NULL CHECK (reference_type IN ('order', 'membership')),
      reference_id INTEGER NOT NULL,
      reference_code TEXT NOT NULL,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      upi_app TEXT NOT NULL DEFAULT 'UPI',
      upi_vpa TEXT NOT NULL DEFAULT '',
      gateway_name TEXT NOT NULL DEFAULT 'NIMO_UPI_GATEWAY',
      gateway_order_id TEXT NOT NULL DEFAULT '',
      gateway_payment_id TEXT NOT NULL DEFAULT '',
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Paid', 'Failed', 'Refunded')),
      verified_by TEXT NOT NULL DEFAULT '',
      failure_reason TEXT NOT NULL DEFAULT '',
      raw_gateway_payload TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS counters (
      name TEXT PRIMARY KEY,
      value INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS delivery_applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL UNIQUE REFERENCES customers(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      mobile TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL,
      vehicle_type TEXT NOT NULL DEFAULT 'Bike',
      vehicle_info TEXT NOT NULL DEFAULT '',
      license_number TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
      rejection_reason TEXT NOT NULL DEFAULT '',
      delivery_boy_code TEXT UNIQUE,
      reviewed_by TEXT NOT NULL DEFAULT '',
      reviewed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS auto_coupon_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      trigger_event TEXT NOT NULL UNIQUE,
      discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'flat', 'wallet_cash')),
      discount_value REAL NOT NULL,
      min_order_amount REAL NOT NULL DEFAULT 0,
      max_discount REAL,
      validity_days INTEGER NOT NULL DEFAULT 14,
      is_enabled INTEGER NOT NULL DEFAULT 0,
      total_issued INTEGER NOT NULL DEFAULT 0,
      last_run_at TEXT,
      created_at TEXT NOT NULL
    );
  `);

  // Safe migrations if DB already existed from v1/v2/v3
  ensureColumn('customers', 'wallet_balance', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('customers', 'membership_plan_id', 'INTEGER');
  ensureColumn('customers', 'membership_expires_at', 'TEXT');
  ensureColumn('customers', 'membership_usage_limit', 'INTEGER NOT NULL DEFAULT 100');
  ensureColumn('customers', 'membership_usage_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('customers', 'customer_code', 'TEXT');
  ensureColumn('customers', 'delivery_boy_code', 'TEXT');
  ensureColumn('customers', 'delivery_approved', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('customers', 'delivery_boy_id', 'INTEGER');
  ensureColumn('delivery_boys', 'delivery_boy_code', 'TEXT');
  ensureColumn('delivery_boys', 'customer_id', 'INTEGER');
  ensureColumn('products', 'brand', "TEXT NOT NULL DEFAULT 'NIMO Studio'");
  ensureColumn('products', 'is_trending', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('products', 'is_best_seller', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('products', 'views_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('products', 'likes_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('orders', 'wallet_used', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('orders', 'estimated_delivery_date', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('orders', 'payment_txn_id', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('orders', 'membership_plan_id', 'INTEGER');
  ensureColumn('orders', 'cancellation_reason', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('reels', 'customer_id', 'INTEGER REFERENCES customers(id)');
  ensureColumn('reels', 'status', "TEXT NOT NULL DEFAULT 'approved'");
  ensureColumn('reels', 'rejection_reason', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('reels', 'media_type', "TEXT NOT NULL DEFAULT 'image'");

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_delivery_boy_code ON customers(delivery_boy_code) WHERE delivery_boy_code IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_boys_code ON delivery_boys(delivery_boy_code) WHERE delivery_boy_code IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_boys_customer_id ON delivery_boys(customer_id) WHERE customer_id IS NOT NULL;
  `);

  migrateOrdersPaymentCheck();
  migrateCouponsWalletCashCheck();
  migrateWheelWalletCashCheck();

  db.exec(`
    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  seedInitialData();
  seedUpgradeData();
  seedV3UpgradeData();
  migrateExistingUsdToInr();
  seedV4UpgradeData();
}

function migrateOrdersPaymentCheck(): void {
  const row = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='orders'")
    .get() as { sql?: string } | undefined;
  if (!row?.sql || row.sql.includes("'WALLET'")) {
    return;
  }
  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE orders_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          order_number TEXT NOT NULL UNIQUE,
          customer_id INTEGER NOT NULL REFERENCES customers(id),
          delivery_boy_id INTEGER REFERENCES delivery_boys(id),
          status TEXT NOT NULL DEFAULT 'Placed',
          payment_method TEXT NOT NULL CHECK (payment_method IN ('COD', 'ONLINE', 'WALLET')),
          payment_status TEXT NOT NULL DEFAULT 'Pending',
          payment_reference TEXT NOT NULL DEFAULT '',
          subtotal REAL NOT NULL,
          membership_discount REAL NOT NULL DEFAULT 0,
          coupon_code TEXT NOT NULL DEFAULT '',
          coupon_discount REAL NOT NULL DEFAULT 0,
          wallet_used REAL NOT NULL DEFAULT 0,
          shipping_fee REAL NOT NULL DEFAULT 0,
          total_amount REAL NOT NULL,
          shipping_address_json TEXT NOT NULL,
          estimated_delivery_date TEXT NOT NULL DEFAULT '',
          tracking_note TEXT NOT NULL DEFAULT 'Order received and awaiting confirmation.',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        INSERT INTO orders_new (
          id, order_number, customer_id, delivery_boy_id, status, payment_method,
          payment_status, payment_reference, subtotal, membership_discount,
          coupon_code, coupon_discount, wallet_used, shipping_fee, total_amount,
          shipping_address_json, estimated_delivery_date, tracking_note, created_at, updated_at
        )
        SELECT
          id, order_number, customer_id, delivery_boy_id, status, payment_method,
          payment_status, payment_reference, subtotal, membership_discount,
          coupon_code, coupon_discount, COALESCE(wallet_used, 0), shipping_fee, total_amount,
          shipping_address_json, COALESCE(estimated_delivery_date, ''), tracking_note, created_at, updated_at
        FROM orders;

        DROP TABLE orders;
        ALTER TABLE orders_new RENAME TO orders;
      `);
    })();
  } finally {
    db.pragma('foreign_keys = ON');
  }
}

function seedInitialData(): void {
  const categoryCount = db.prepare('SELECT COUNT(*) as c FROM categories').get() as { c: number };
  if (categoryCount.c > 0) return;

  const now = new Date().toISOString();

  const insertCat = db.prepare(
    'INSERT INTO categories (name, slug, description, sort_order) VALUES (?, ?, ?, ?)'
  );
  const categories = [
    ['Shirts', 'shirts', 'Tailored Oxford, linen, and overshirt silhouettes', 1],
    ['T-Shirts', 't-shirts', 'Heavyweight organic cotton and jersey essentials', 2],
    ['Jeans', 'jeans', 'Raw selvedge and rinsed indigo denim', 3],
    ['Pants', 'pants', 'Pleated wool-blend and relaxed architectural trousers', 4],
    ['Shoes', 'shoes', 'Full-grain calfskin sneakers and suede boots', 5],
    ['Accessories', 'accessories', 'Leather bags, watches, eyewear, and belts', 6],
  ];

  const catIds: Record<string, number> = {};
  for (const [name, slug, desc, sort] of categories) {
    const res = insertCat.run(name, slug, desc, sort);
    catIds[String(slug)] = Number(res.lastInsertRowid);
  }

  const insertProd = db.prepare(`
    INSERT INTO products (
      name, slug, brand, category_id, description, price, compare_at_price, stock,
      sizes_json, colors_json, image_url, gallery_json, is_featured, is_new_arrival, is_trending, is_best_seller, is_active, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);

  const products = [
    [
      'Atelier Linen Overshirt',
      'atelier-linen-overshirt',
      'NIMO Atelier',
      catIds['shirts'],
      'Cut from breathable Belgian flax linen with corozo nut buttons, relaxed shoulder seam, and single chest pocket. Tailored for effortless layering.',
      1899,
      2499,
      28,
      JSON.stringify(['S', 'M', 'L', 'XL']),
      JSON.stringify([{ name: 'Sage Ivory', hex: '#E8E4D9' }, { name: 'Charcoal', hex: '#2F3033' }]),
      '/src/assets/images/product_shirts_tshirts_1796476589200.jpg',
      JSON.stringify(['/src/assets/images/product_shirts_tshirts_1796476589200.jpg', '/src/assets/images/hero_nimo_editorial_1796476588953.jpg']),
      1,
      1,
      1,
      1,
    ],
    [
      'Brushed Flannel Studio Shirt',
      'brushed-flannel-studio-shirt',
      'NIMO Studio',
      catIds['shirts'],
      'Double-brushed cotton twill shirt in structured charcoal melange with crisp collar stand and twin utility pockets.',
      1999,
      2699,
      19,
      JSON.stringify(['S', 'M', 'L', 'XL']),
      JSON.stringify([{ name: 'Slate Charcoal', hex: '#383A3E' }, { name: 'Warm Sand', hex: '#D6CCBE' }]),
      '/src/assets/images/hero_nimo_editorial_1796476588953.jpg',
      JSON.stringify(['/src/assets/images/hero_nimo_editorial_1796476588953.jpg']),
      1,
      0,
      1,
      0,
    ],
    [
      'Heavyweight 280GSM Supima Tee',
      'heavyweight-280gsm-supima-tee',
      'NIMO Basics',
      catIds['t-shirts'],
      'Knitted from extra-long-staple organic Supima cotton with a structured ribbed neckline and clean boxy drape.',
      899,
      1199,
      54,
      JSON.stringify(['XS', 'S', 'M', 'L', 'XL']),
      JSON.stringify([{ name: 'Chalk White', hex: '#F6F4EF' }, { name: 'Onyx Black', hex: '#171717' }]),
      '/src/assets/images/product_shirts_tshirts_1796476589200.jpg',
      JSON.stringify(['/src/assets/images/product_shirts_tshirts_1796476589200.jpg']),
      1,
      1,
      1,
      1,
    ],
    [
      'Architectural Drop-Shoulder Tee',
      'architectural-drop-shoulder-tee',
      'NIMO Street',
      catIds['t-shirts'],
      'Minimalist everyday crewneck jersey t-shirt enzyme-washed for soft hand-feel and lasting collar shape.',
      799,
      1099,
      40,
      JSON.stringify(['S', 'M', 'L', 'XL']),
      JSON.stringify([{ name: 'Bone', hex: '#EAE6DD' }, { name: 'Espresso', hex: '#3B2F2A' }]),
      '/src/assets/images/lookbook_reel_portrait_1796476590382.jpg',
      JSON.stringify(['/src/assets/images/lookbook_reel_portrait_1796476590382.jpg']),
      0,
      1,
      1,
      0,
    ],
    [
      'Kuroki 14oz Selvedge Jeans',
      'kuroki-14oz-selvedge-jeans',
      'NIMO Denim',
      catIds['jeans'],
      'Straight-tapered raw indigo denim woven on vintage shuttle looms with red-line selvedge ID, copper rivets, and vegetable-tanned leather patch.',
      2799,
      3499,
      22,
      JSON.stringify(['28', '30', '32', '34', '36']),
      JSON.stringify([{ name: 'Raw Indigo', hex: '#1E2A44' }, { name: 'Washed Ink', hex: '#2D3442' }]),
      '/src/assets/images/product_jeans_pants_1796476588669.jpg',
      JSON.stringify(['/src/assets/images/product_jeans_pants_1796476588669.jpg']),
      1,
      1,
      1,
      1,
    ],
    [
      'Relaxed Vintage Wash Denim',
      'relaxed-vintage-wash-denim',
      'NIMO Denim',
      catIds['jeans'],
      'Mid-rise relaxed straight jeans rinsed in mineral enzymes for broken-in comfort from day one.',
      2399,
      2999,
      16,
      JSON.stringify(['28', '30', '32', '34']),
      JSON.stringify([{ name: 'Deep Rinse', hex: '#232F46' }]),
      '/src/assets/images/hero_nimo_editorial_1796476588953.jpg',
      JSON.stringify(['/src/assets/images/hero_nimo_editorial_1796476588953.jpg']),
      0,
      0,
      0,
      1,
    ],
    [
      'Double-Pleated Wool Blend Trousers',
      'double-pleated-wool-trousers',
      'NIMO Atelier',
      catIds['pants'],
      'Tailored charcoal flannel trousers featuring sharp front pleats, side-tab waist adjusters, and a clean cuffed hem.',
      2599,
      3199,
      24,
      JSON.stringify(['28', '30', '32', '34', '36']),
      JSON.stringify([{ name: 'Heather Charcoal', hex: '#3D3F43' }, { name: 'Taupe', hex: '#7D7469' }]),
      '/src/assets/images/product_jeans_pants_1796476588669.jpg',
      JSON.stringify(['/src/assets/images/product_jeans_pants_1796476588669.jpg', '/src/assets/images/lookbook_reel_portrait_1796476590382.jpg']),
      1,
      1,
      0,
      1,
    ],
    [
      'Tailored Studio Chino Pants',
      'tailored-studio-chino-pants',
      'NIMO Studio',
      catIds['pants'],
      'Stretch compact-twill trousers with concealed coin pocket and clean tapered ankle.',
      1799,
      2299,
      31,
      JSON.stringify(['28', '30', '32', '34', '36']),
      JSON.stringify([{ name: 'Slate', hex: '#474A4E' }, { name: 'Stone', hex: '#CFC7B8' }]),
      '/src/assets/images/lookbook_reel_portrait_1796476590382.jpg',
      JSON.stringify(['/src/assets/images/lookbook_reel_portrait_1796476590382.jpg']),
      0,
      1,
      1,
      0,
    ],
    [
      'Calfskin Court Low Sneakers',
      'calfskin-court-low-sneakers',
      'NIMO Footwear',
      catIds['shoes'],
      'Hand-stitched full-grain pebbled calfskin sneakers lined in supple tan leather with stitched Margom cup soles.',
      3499,
      4299,
      15,
      JSON.stringify(['40', '41', '42', '43', '44']),
      JSON.stringify([{ name: 'Chalk Cream', hex: '#F3EFE6' }]),
      '/src/assets/images/product_shoes_footwear_1796476589276.jpg',
      JSON.stringify(['/src/assets/images/product_shoes_footwear_1796476589276.jpg']),
      1,
      1,
      1,
      1,
    ],
    [
      'Goodyear Suede Chelsea Boots',
      'goodyear-suede-chelsea-boots',
      'NIMO Footwear',
      catIds['shoes'],
      'Water-repellent Italian espresso suede Chelsea boots built on a storm-welted outsole.',
      4499,
      5499,
      12,
      JSON.stringify(['40', '41', '42', '43', '44']),
      JSON.stringify([{ name: 'Espresso Suede', hex: '#3B2820' }]),
      '/src/assets/images/product_shoes_footwear_1796476589276.jpg',
      JSON.stringify(['/src/assets/images/product_shoes_footwear_1796476589276.jpg']),
      1,
      0,
      0,
      1,
    ],
    [
      'Pebbled Leather Crossbody Bag',
      'pebbled-leather-crossbody-bag',
      'NIMO Goods',
      catIds['accessories'],
      'Structured everyday flap crossbody crafted from matte black full-grain cowhide with brushed nickel hardware and adjustable strap.',
      2999,
      3799,
      18,
      JSON.stringify(['One Size']),
      JSON.stringify([{ name: 'Matte Black', hex: '#161616' }]),
      '/src/assets/images/product_fashion_accessories_1796476589772.jpg',
      JSON.stringify(['/src/assets/images/product_fashion_accessories_1796476589772.jpg']),
      1,
      1,
      1,
      0,
    ],
    [
      'NIMO Chronograph & Acetate Set',
      'nimo-chronograph-acetate-set',
      'NIMO Goods',
      catIds['accessories'],
      'Brushed 316L steel quartz dress watch paired with polarized acetate frames and braided leather belt.',
      2699,
      3499,
      20,
      JSON.stringify(['One Size']),
      JSON.stringify([{ name: 'Steel / Onyx', hex: '#4B4E53' }]),
      '/src/assets/images/product_fashion_accessories_1796476589772.jpg',
      JSON.stringify(['/src/assets/images/product_fashion_accessories_1796476589772.jpg']),
      0,
      1,
      0,
      1,
    ],
  ];

  const prodIds: number[] = [];
  for (const p of products) {
    const res = insertProd.run(...p, now);
    prodIds.push(Number(res.lastInsertRowid));
  }

  const insertOffer = db.prepare(`
    INSERT INTO offers (title, subtitle, badge_text, discount_pct, category_slug, banner_image, is_active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?)
  `);

  insertOffer.run(
    'Grand Fashion Edit — Up to 25% Off',
    'Tailored shirts, raw selvedge denim, and full-grain leather sneakers ready for fast dispatch.',
    'SEASONAL SALE',
    25,
    '',
    '/src/assets/images/hero_nimo_editorial_1796476588953.jpg',
    now
  );
  insertOffer.run(
    'Linen & Heavyweight Cotton Capsule',
    'Breathable Belgian flax overshirts and 280GSM organic Supima tees starting at ₹799.',
    'TRENDING NOW',
    20,
    'shirts',
    '/src/assets/images/product_shirts_tshirts_1796476589200.jpg',
    now
  );
  insertOffer.run(
    'Footwear & Leather Goods Week',
    'Italian suede Chelsea boots, court low sneakers, and structured crossbody bags.',
    'BEST SELLERS',
    15,
    'shoes',
    '/src/assets/images/product_shoes_footwear_1796476589276.jpg',
    now
  );

  const insertCoupon = db.prepare(`
    INSERT INTO coupons (
      code, title, discount_type, discount_value, min_order_amount, max_discount,
      is_one_time_per_user, is_single_global_use, source, is_active, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, 0, 'admin', 1, ?)
  `);
  insertCoupon.run('NIMO10', '10% Off First Order', 'percent', 10, 999, 600, now);
  insertCoupon.run('STYLE20', '₹400 Off Orders Above ₹2,499', 'flat', 400, 2499, 400, now);

  const insertReel = db.prepare(`
    INSERT INTO reels (title, caption, media_url, product_id, likes_count, shares_count, is_active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?)
  `);
  insertReel.run(
    'Trench & Tailored Wool Motion Look',
    'Golden hour styling with the Double-Pleated Wool Blend Trousers and Supima Tee.',
    '/src/assets/images/lookbook_reel_portrait_1796476590382.jpg',
    prodIds[6] || prodIds[0],
    142,
    29,
    now
  );
  insertReel.run(
    'Travertine Studio: Linen & Cotton',
    'Inside our breathable Belgian linen overshirt and 280GSM heavyweight tee capsule.',
    '/src/assets/images/product_shirts_tshirts_1796476589200.jpg',
    prodIds[0],
    98,
    18,
    now
  );
  insertReel.run(
    'Selvedge Indigo & Calfskin Pairing',
    'How to cuff 14oz Kuroki selvedge denim over chalk-white court sneakers.',
    '/src/assets/images/product_shoes_footwear_1796476589276.jpg',
    prodIds[8] || prodIds[0],
    176,
    41,
    now
  );
  insertReel.run(
    'Everyday Carry: Pebbled Leather',
    'Clean hardware, structured profile, and brushed steel accents for city transit.',
    '/src/assets/images/product_fashion_accessories_1796476589772.jpg',
    prodIds[10] || prodIds[0],
    84,
    14,
    now
  );
}

function seedUpgradeData(): void {
  // Ensure existing seeded products get trending/best seller flags & brands on upgrade
  db.prepare(`
    UPDATE products SET
      is_trending = CASE WHEN id IN (1,2,3,4,5,8,9,11) THEN 1 ELSE is_trending END,
      is_best_seller = CASE WHEN id IN (1,3,5,6,7,9,10,12) THEN 1 ELSE is_best_seller END
    WHERE is_trending = 0 AND is_best_seller = 0
  `).run();

  // Seed additional promotional banners if only 2 existed from v1
  const bannerCount = (db.prepare("SELECT COUNT(*) as c FROM offers WHERE banner_image != ''").get() as { c: number }).c;
  if (bannerCount < 2) {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO offers (title, subtitle, badge_text, discount_pct, category_slug, banner_image, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
    `).run(
      'Linen & Heavyweight Cotton Capsule',
      'Breathable Belgian flax overshirts and 280GSM organic Supima tees.',
      'TRENDING NOW',
      20,
      'shirts',
      '/src/assets/images/product_shirts_tshirts_1796476589200.jpg',
      now
    );
    db.prepare(`
      INSERT INTO offers (title, subtitle, badge_text, discount_pct, category_slug, banner_image, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
    `).run(
      'Footwear & Leather Goods Week',
      'Italian suede Chelsea boots, court sneakers, and crossbody bags.',
      'BEST SELLERS',
      15,
      'shoes',
      '/src/assets/images/product_shoes_footwear_1796476589276.jpg',
      now
    );
  }

  // Seed Lucky Wheel segments if empty
  const wheelCount = (db.prepare('SELECT COUNT(*) as c FROM lucky_wheel_segments').get() as { c: number }).c;
  if (wheelCount === 0) {
    const insertSeg = db.prepare(`
      INSERT INTO lucky_wheel_segments (label, discount_type, discount_value, min_order_amount, max_discount, weight, is_active)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `);
    insertSeg.run('10% OFF', 'percent', 10, 799, 600, 25);
    insertSeg.run('₹250 OFF', 'flat', 250, 1499, 250, 20);
    insertSeg.run('15% OFF', 'percent', 15, 1199, 800, 18);
    insertSeg.run('₹500 OFF', 'flat', 500, 2499, 500, 12);
    insertSeg.run('20% OFF', 'percent', 20, 1999, 1000, 15);
    insertSeg.run('₹150 OFF', 'flat', 150, 999, 150, 10);
  }
}

function migrateExistingUsdToInr(): void {
  const alreadyMigrated = db
    .prepare("SELECT value FROM app_meta WHERE key = 'currency_inr_v1'")
    .get() as { value: string } | undefined;
  if (alreadyMigrated) return;

  db.transaction(() => {
    const priceMap: Record<string, [number, number]> = {
      'atelier-linen-overshirt': [1899, 2499],
      'brushed-flannel-studio-shirt': [1999, 2699],
      'heavyweight-280gsm-supima-tee': [899, 1199],
      'architectural-drop-shoulder-tee': [799, 1099],
      'kuroki-14oz-selvedge-jeans': [2799, 3499],
      'relaxed-vintage-wash-denim': [2399, 2999],
      'double-pleated-wool-trousers': [2599, 3199],
      'tailored-studio-chino-pants': [1799, 2299],
      'calfskin-court-low-sneakers': [3499, 4299],
      'goodyear-suede-chelsea-boots': [4499, 5499],
      'pebbled-leather-crossbody-bag': [2999, 3799],
      'nimo-chronograph-acetate-set': [2699, 3499],
    };

    const updProd = db.prepare('UPDATE products SET price = ?, compare_at_price = ? WHERE slug = ? AND price < 400');
    for (const [slug, [inrPrice, inrCompare]] of Object.entries(priceMap)) {
      updProd.run(inrPrice, inrCompare, slug);
    }

    db.prepare(
      "UPDATE offers SET title = 'Complimentary Express Shipping Over ₹999' WHERE title LIKE '%$150%'"
    ).run();
    db.prepare(
      "UPDATE offers SET subtitle = REPLACE(subtitle, '$38', '₹799') WHERE subtitle LIKE '%$38%'"
    ).run();

    db.prepare(
      "UPDATE coupons SET min_order_amount = 999, max_discount = 600 WHERE code = 'NIMO10' AND min_order_amount < 500"
    ).run();
    db.prepare(
      "UPDATE coupons SET title = '₹400 Off Orders Above ₹2,499', discount_value = 400, min_order_amount = 2499, max_discount = 400 WHERE code = 'STYLE20' AND discount_value < 100"
    ).run();

    db.prepare(
      "UPDATE lucky_wheel_segments SET min_order_amount = 799, max_discount = 600 WHERE label = '10% OFF' AND min_order_amount < 500"
    ).run();
    db.prepare(
      "UPDATE lucky_wheel_segments SET label = '₹250 OFF', discount_value = 250, min_order_amount = 1499, max_discount = 250 WHERE label = '$15 OFF'"
    ).run();
    db.prepare(
      "UPDATE lucky_wheel_segments SET min_order_amount = 1199, max_discount = 800 WHERE label = '15% OFF' AND min_order_amount < 500"
    ).run();
    db.prepare(
      "UPDATE lucky_wheel_segments SET label = '₹500 OFF', discount_value = 500, min_order_amount = 2499, max_discount = 500 WHERE label = '$25 OFF'"
    ).run();
    db.prepare(
      "UPDATE lucky_wheel_segments SET min_order_amount = 1999, max_discount = 1000 WHERE label = '20% OFF' AND min_order_amount < 500"
    ).run();
    db.prepare(
      "UPDATE lucky_wheel_segments SET label = '₹150 OFF', discount_value = 150, min_order_amount = 999, max_discount = 150 WHERE label = '$10 OFF'"
    ).run();

    db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('currency_inr_v1', 'done')").run();
  })();
}

function seedV3UpgradeData(): void {
  const now = new Date().toISOString();

  const planCount = (db.prepare('SELECT COUNT(*) as c FROM membership_plans').get() as { c: number }).c;
  if (planCount === 0) {
    const insertPlan = db.prepare(`
      INSERT INTO membership_plans (name, slug, price, discount_pct, validity_days, max_uses, shipping_perk, description, is_active, sort_order, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);
    insertPlan.run(
      'Silver',
      'silver',
      0,
      5,
      365,
      50,
      'Free shipping over ₹999',
      'Complimentary starter tier on registration with 5% instant savings on every order.',
      1,
      now
    );
    insertPlan.run(
      'Gold',
      'gold',
      499,
      10,
      365,
      100,
      'Always Free Express Shipping',
      '10% automatic member discount at checkout plus unlimited complimentary express delivery.',
      2,
      now
    );
    insertPlan.run(
      'Obsidian',
      'obsidian',
      1499,
      15,
      365,
      200,
      'Priority Dispatch & Free Returns',
      'Maximum 15% verified discount on all fashion drops, priority dispatch, and complimentary returns.',
      3,
      now
    );
  }

  const defaultSettings: [string, string][] = [
    ['store_name', 'NIMO FASHION'],
    ['app_logo_url', ''],
    ['support_email', 'support@nimofashion.com'],
    ['support_phone', '+91 80 4568 9200'],
    ['free_shipping_threshold', '999'],
    ['standard_shipping_fee', '79'],
    ['upi_merchant_vpa', process.env.NIMO_UPI_VPA?.trim() || 'nimofashion@icici'],
    ['upi_merchant_name', 'NIMO FASHION'],
    ['upi_qr_image_url', '/assets/aistudio/Screenshot_2026-12-03-20-05-25-419_com.phonepe.app-edit_d3e23532.jpg'],
    ['allow_customer_reels', 'true'],
  ];

  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO site_settings (key, value, updated_at) VALUES (?, ?, ?)'
  );
  for (const [k, v] of defaultSettings) {
    insertSetting.run(k, v, now);
  }

  // Ensure existing customers have validity/usage defaults populated if null
  const yearOut = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare(
    'UPDATE customers SET membership_expires_at = ? WHERE membership_expires_at IS NULL'
  ).run(yearOut);
}

function migrateCouponsWalletCashCheck(): void {
  const row = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='coupons'")
    .get() as { sql?: string } | undefined;
  if (!row?.sql || row.sql.includes("'wallet_cash'")) {
    return;
  }
  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE coupons_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          code TEXT NOT NULL UNIQUE COLLATE NOCASE,
          title TEXT NOT NULL,
          discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'flat', 'wallet_cash')),
          discount_value REAL NOT NULL,
          min_order_amount REAL NOT NULL DEFAULT 0,
          max_discount REAL,
          is_one_time_per_user INTEGER NOT NULL DEFAULT 1,
          is_single_global_use INTEGER NOT NULL DEFAULT 0,
          owner_customer_id INTEGER REFERENCES customers(id),
          source TEXT NOT NULL DEFAULT 'admin',
          is_active INTEGER NOT NULL DEFAULT 1,
          expires_at TEXT,
          created_at TEXT NOT NULL
        );

        INSERT INTO coupons_new (
          id, code, title, discount_type, discount_value, min_order_amount, max_discount,
          is_one_time_per_user, is_single_global_use, owner_customer_id, source, is_active, expires_at, created_at
        )
        SELECT
          id, code, title, discount_type, discount_value, min_order_amount, max_discount,
          is_one_time_per_user, is_single_global_use, owner_customer_id, source, is_active, expires_at, created_at
        FROM coupons;

        DROP TABLE coupons;
        ALTER TABLE coupons_new RENAME TO coupons;
      `);
    })();
  } finally {
    db.pragma('foreign_keys = ON');
  }
}

function migrateWheelWalletCashCheck(): void {
  const row = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='lucky_wheel_segments'")
    .get() as { sql?: string } | undefined;
  if (!row?.sql || row.sql.includes("'wallet_cash'")) {
    return;
  }
  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE lucky_wheel_segments_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          label TEXT NOT NULL,
          discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'flat', 'wallet_cash')),
          discount_value REAL NOT NULL,
          min_order_amount REAL NOT NULL DEFAULT 799,
          max_discount REAL NOT NULL DEFAULT 800,
          weight INTEGER NOT NULL DEFAULT 15,
          is_active INTEGER NOT NULL DEFAULT 1
        );

        INSERT INTO lucky_wheel_segments_new (
          id, label, discount_type, discount_value, min_order_amount, max_discount, weight, is_active
        )
        SELECT
          id, label, discount_type, discount_value, min_order_amount, max_discount, weight, is_active
        FROM lucky_wheel_segments;

        DROP TABLE lucky_wheel_segments;
        ALTER TABLE lucky_wheel_segments_new RENAME TO lucky_wheel_segments;
      `);
    })();
  } finally {
    db.pragma('foreign_keys = ON');
  }
}

function seedV4UpgradeData(): void {
  const now = new Date().toISOString();

  // Atomic counter for sequential NIMO-DB-XXXXXX IDs
  db.prepare("INSERT OR IGNORE INTO counters (name, value) VALUES ('delivery_boy_id', 0)").run();

  // Ensure every customer has a CUST-XXXXX code
  db.prepare("UPDATE customers SET customer_code = 'CUST-' || printf('%05d', id) WHERE customer_code IS NULL OR customer_code = ''").run();

  // Ensure app_logo_url exists in settings
  db.prepare("INSERT OR IGNORE INTO site_settings (key, value, updated_at) VALUES ('app_logo_url', '', ?)").run(now);

  // Enforce lowest ₹151 membership plan price and remove free active starter memberships
  const min151Done = db.prepare("SELECT value FROM app_meta WHERE key = 'v4_membership_min_151'").get();
  if (!min151Done) {
    db.transaction(() => {
      db.prepare(`
        UPDATE membership_plans
        SET price = 151,
            description = CASE
              WHEN slug = 'silver' THEN 'Starter privilege card starting at ₹151 online payment + admin verification for 5% instant order discounts.'
              ELSE description
            END
        WHERE price < 151
      `).run();

      // Any customer with an active membership that does not have a Paid membership purchase is deactivated until paid & verified
      db.prepare(`
        UPDATE customers
        SET membership_tier = 'Standard',
            membership_discount_pct = 0,
            membership_active = 0,
            membership_card_number = NULL
        WHERE membership_active = 1
          AND id NOT IN (SELECT DISTINCT customer_id FROM membership_purchases WHERE payment_status = 'Paid')
      `).run();

      db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('v4_membership_min_151', 'done')").run();
    })();
  }

  // Always guarantee no active plan costs under ₹151
  db.prepare('UPDATE membership_plans SET price = 151 WHERE price < 151').run();

  // Seed Win Money wallet cash segments on Lucky Wheel
  const wheelMoneyDone = db.prepare("SELECT value FROM app_meta WHERE key = 'v4_wheel_win_money'").get();
  if (!wheelMoneyDone) {
    db.transaction(() => {
      const hasCash = (db.prepare("SELECT COUNT(*) as c FROM lucky_wheel_segments WHERE discount_type = 'wallet_cash'").get() as { c: number }).c;
      if (hasCash === 0) {
        const insertSeg = db.prepare(`
          INSERT INTO lucky_wheel_segments (label, discount_type, discount_value, min_order_amount, max_discount, weight, is_active)
          VALUES (?, 'wallet_cash', ?, 0, ?, ?, 1)
        `);
        insertSeg.run('₹50 WIN MONEY', 50, 50, 18);
        insertSeg.run('₹100 WIN MONEY', 100, 100, 10);
      }
      db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('v4_wheel_win_money', 'done')").run();
    })();
  }

  // Seed Admin-Controlled Automatic Coupon Rules
  const ruleCount = (db.prepare('SELECT COUNT(*) as c FROM auto_coupon_rules').get() as { c: number }).c;
  if (ruleCount === 0) {
    const insRule = db.prepare(`
      INSERT INTO auto_coupon_rules (
        name, trigger_event, discount_type, discount_value, min_order_amount, max_discount, validity_days, is_enabled, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insRule.run('Welcome Registration Auto-Coupon', 'welcome_register', 'percent', 10, 799, 500, 14, 0, now);
    insRule.run('High-Value Order (₹2,500+) Auto-Reward', 'high_value_order', 'flat', 200, 1499, 200, 21, 0, now);
    insRule.run('Wallet Win Money Bonus Drop (Admin Run)', 'loyalty_drop', 'wallet_cash', 75, 0, 75, 14, 0, now);
  }
}

