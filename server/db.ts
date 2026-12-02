import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AccountRecord,
  AccountRole,
  AccountStatus,
  AuthUser,
  BootstrapPayload,
  CapacityStatus,
  CustomerProfile,
  GroupOrder,
  GroupOrderItem,
  Kitchen,
  KitchenMetric,
  MenuItem,
  OrderItem,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  RoleHint,
  SavedAddress,
  SplitMode,
} from '../src/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'savora.db');
const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS kitchens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    locality TEXT NOT NULL,
    pin_code TEXT NOT NULL,
    cuisine TEXT NOT NULL,
    description TEXT NOT NULL,
    prep_minutes INTEGER NOT NULL DEFAULT 25,
    rating REAL NOT NULL DEFAULT 4.8,
    review_count INTEGER NOT NULL DEFAULT 1,
    capacity_status TEXT NOT NULL DEFAULT 'open',
    image_url TEXT NOT NULL,
    is_featured INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS menu_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kitchen_id INTEGER NOT NULL REFERENCES kitchens(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    price_inr INTEGER NOT NULL,
    allergens_json TEXT NOT NULL DEFAULT '[]',
    dietary_tags_json TEXT NOT NULL DEFAULT '[]',
    is_available INTEGER NOT NULL DEFAULT 1,
    is_signature INTEGER NOT NULL DEFAULT 0,
    prep_minutes INTEGER NOT NULL DEFAULT 20,
    image_url TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS customer_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_key TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    allergies_json TEXT NOT NULL DEFAULT '[]',
    strict_guardrail INTEGER NOT NULL DEFAULT 1,
    dietary_preference TEXT NOT NULL DEFAULT 'No preference',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS saved_addresses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_key TEXT NOT NULL,
    label TEXT NOT NULL,
    recipient_name TEXT NOT NULL,
    street_line TEXT NOT NULL,
    locality TEXT NOT NULL,
    pin_code TEXT NOT NULL,
    landmark TEXT NOT NULL DEFAULT '',
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS favorites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_key TEXT NOT NULL,
    kitchen_id INTEGER NOT NULL REFERENCES kitchens(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(customer_key, kitchen_id)
  );

  CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'customer',
    status TEXT NOT NULL DEFAULT 'active',
    assigned_kitchen_name TEXT,
    password_hash TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_code TEXT NOT NULL UNIQUE,
    customer_key TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    kitchen_id INTEGER NOT NULL REFERENCES kitchens(id),
    kitchen_name TEXT NOT NULL,
    locality TEXT NOT NULL,
    delivery_address TEXT NOT NULL,
    pin_code TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'placed',
    delivery_pin TEXT NOT NULL,
    estimated_minutes INTEGER NOT NULL DEFAULT 30,
    subtotal_inr INTEGER NOT NULL,
    delivery_fee_inr INTEGER NOT NULL,
    discount_inr INTEGER NOT NULL DEFAULT 0,
    total_inr INTEGER NOT NULL,
    payment_method TEXT NOT NULL DEFAULT 'COD',
    coupon_code TEXT,
    eco_delivery INTEGER NOT NULL DEFAULT 1,
    allergy_notes TEXT NOT NULL DEFAULT '',
    group_order_code TEXT,
    split_mode TEXT,
    rating INTEGER,
    feedback_text TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    menu_item_id INTEGER NOT NULL,
    item_name TEXT NOT NULL,
    unit_price_inr INTEGER NOT NULL,
    quantity INTEGER NOT NULL,
    participant_name TEXT,
    allergens_json TEXT NOT NULL DEFAULT '[]'
  );

  CREATE TABLE IF NOT EXISTS group_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    kitchen_id INTEGER NOT NULL REFERENCES kitchens(id),
    host_name TEXT NOT NULL,
    split_mode TEXT NOT NULL DEFAULT 'itemized',
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS group_order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_order_id INTEGER NOT NULL REFERENCES group_orders(id) ON DELETE CASCADE,
    participant_name TEXT NOT NULL,
    menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
    quantity INTEGER NOT NULL DEFAULT 1,
    allergy_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// Safe additive migration for existing SQLite DBs
const orderCols = (db.prepare('PRAGMA table_info(orders)').all() as { name: string }[]).map((c) => c.name);
if (!orderCols.includes('discount_inr')) {
  db.exec(`ALTER TABLE orders ADD COLUMN discount_inr INTEGER NOT NULL DEFAULT 0`);
}
if (!orderCols.includes('payment_method')) {
  db.exec(`ALTER TABLE orders ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'COD'`);
}
if (!orderCols.includes('coupon_code')) {
  db.exec(`ALTER TABLE orders ADD COLUMN coupon_code TEXT`);
}
if (!orderCols.includes('eco_delivery')) {
  db.exec(`ALTER TABLE orders ADD COLUMN eco_delivery INTEGER NOT NULL DEFAULT 1`);
}

const accountCols = (db.prepare('PRAGMA table_info(accounts)').all() as { name: string }[]).map((c) => c.name);
if (!accountCols.includes('password_hash')) {
  db.exec(`ALTER TABLE accounts ADD COLUMN password_hash TEXT`);
}

const menuCols = (db.prepare('PRAGMA table_info(menu_items)').all() as { name: string }[]).map((c) => c.name);
if (!menuCols.includes('image_url')) {
  db.exec(`ALTER TABLE menu_items ADD COLUMN image_url TEXT NOT NULL DEFAULT ''`);
}

const DISH_IMAGE_BY_NAME: Record<string, string> = {
  'Indiranagar Saffron Mutton Dum Handi': '/src/assets/images/dish_dum_biryani_1796222528754.jpg',
  'Jackfruit & Rosewater Subz Biryani': '/src/assets/images/dish_jackfruit_biryani_1796222550081.jpg',
  'Charred Pepper Chicken Seekh': '/src/assets/images/dish_pepper_seekh_1796222528994.jpg',
  'Burani Garlic Raita & Salan': '/src/assets/images/dish_garlic_salan_1796222550746.jpg',
  'Cultured Ghee Benne Masala Dosa': '/src/assets/images/dish_masala_dosa_1796222529825.jpg',
  'Cold-Pressed Coconut Set Dosa': '/src/assets/images/dish_set_dosa_1796222550042.jpg',
  'Mallige Idli & Podi Crisp': '/src/assets/images/dish_idli_podi_1796222530165.jpg',
  'Chikmagalur Brass Davara Filter Coffee': '/src/assets/images/dish_filter_coffee_1796222532282.jpg',
  'Kundapur Ghee Roast & Lacy Appam': '/src/assets/images/dish_coastal_appam_1796222530830.jpg',
  'Malabar Coconut Vegetable Stew & Appam': '/src/assets/images/dish_malabar_stew_1796222550143.jpg',
  'Tamarind Seer Fish Curry Bowl': '/src/assets/images/dish_fish_curry_1796222551475.jpg',
  'Roasted Cashew & Soy Pepper Tofu': '/src/assets/images/dish_pepper_tofu_1796222625035.jpg',
  'Malabar Cardamom & Pearl Sugar Knot': '/src/assets/images/dish_cardamom_knot_1796222625673.jpg',
  'Roasted Pistachio & Dark Ganache Tart': '/src/assets/images/dish_pistachio_tart_1796222626235.jpg',
  'Avocado, Sesame & Chili Crisp Tartine': '/src/assets/images/dish_avocado_tartine_1796222626555.jpg',
  'Coorg Estate Cascara Cold Brew': '/src/assets/images/dish_cold_brew_1796222627294.jpg',
  'Malleshwaram Grand Brass Thali': '/src/assets/images/dish_brass_thali_1796222627176.jpg',
  'Jain Satvik No-Onion-Garlic Meal Box': '/src/assets/images/dish_satvik_box_1796222628289.jpg',
  'Crispy Peanut & Curry Leaf Chikki Bowl': '/src/assets/images/dish_chikki_bowl_1796222628791.jpg',
  'Spiced Kokum & Mint Buttermilk': '/src/assets/images/dish_kokum_buttermilk_1796222628271.jpg',
};

const backfillDishImage = db.prepare(`UPDATE menu_items SET image_url = ? WHERE name = ? AND image_url = ''`);
for (const [dishName, dishImg] of Object.entries(DISH_IMAGE_BY_NAME)) {
  backfillDishImage.run(dishImg, dishName);
}

function parseJsonArray(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function computeCouponDiscount(
  couponCode: string | null | undefined,
  subtotalInr: number
): { normalizedCode: string | null; discountInr: number; valid: boolean; error?: string } {
  const code = (couponCode ?? '').trim().toUpperCase();
  if (!code) {
    return { normalizedCode: null, discountInr: 0, valid: true };
  }
  if (code === 'SAVORA20') {
    return { normalizedCode: code, discountInr: Math.min(180, Math.round(subtotalInr * 0.2)), valid: true };
  }
  if (code === 'FIRSTBITE') {
    return { normalizedCode: code, discountInr: Math.min(120, subtotalInr), valid: true };
  }
  if (code === 'ZEROWASTE') {
    return { normalizedCode: code, discountInr: Math.min(50, subtotalInr), valid: true };
  }
  return {
    normalizedCode: null,
    discountInr: 0,
    valid: false,
    error: 'Coupon code not recognized. Try SAVORA20, FIRSTBITE, or ZEROWASTE.',
  };
}

function seedAccountsIfEmpty(): void {
  const count = (db.prepare('SELECT COUNT(*) AS count FROM accounts').get() as { count: number }).count;
  if (count > 0) return;

  const insertAcc = db.prepare(`
    INSERT INTO accounts (full_name, email, phone, role, status, assigned_kitchen_name)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertAcc.run('Aarav Kulkarni', 'aarav.k@bengalurumail.in', '+91 98450 22190', 'customer', 'active', null);
  insertAcc.run('Meera Deshmukh', 'meera.d@indiranagarstudio.in', '+91 98801 44218', 'customer', 'active', null);
  insertAcc.run('Chef Farhan Qureshi', 'farhan@nizamclay.in', '+91 99001 71204', 'kitchen_staff', 'active', 'Nizam Clay & Saffron');
  insertAcc.run('Chef Raghavendra Rao', 'raghav@jayanagartiffin.in', '+91 98455 31092', 'kitchen_staff', 'active', 'Jayanagar Tiffin Atelier');
  insertAcc.run('Poojitha Adoni', 'admin@savorafdms.in', '+91 80411 99001', 'admin', 'active', null);
}

function seedDatabase(): void {
  seedAccountsIfEmpty();
  const existingKitchens = db.prepare('SELECT COUNT(*) AS count FROM kitchens').get() as { count: number };
  if (existingKitchens.count > 0) {
    return;
  }

  const insertKitchen = db.prepare(`
    INSERT INTO kitchens (slug, name, locality, pin_code, cuisine, description, prep_minutes, rating, review_count, capacity_status, image_url, is_featured)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertMenu = db.prepare(`
    INSERT INTO menu_items (kitchen_id, name, category, description, price_inr, allergens_json, dietary_tags_json, is_available, is_signature, prep_minutes, image_url)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const kitchensSeed = [
    {
      slug: 'nizam-clay-indiranagar',
      name: 'Nizam Clay & Saffron',
      locality: 'Indiranagar',
      pinCode: '560038',
      cuisine: 'Deccan Dum Biryani & Kebabs',
      description: 'Slow-cooked earthen handi biryanis sealed with heirloom saffron, toasted nuts, and cold-pressed spices on 100 Feet Road.',
      prepMinutes: 28,
      rating: 4.9,
      reviewCount: 214,
      capacityStatus: 'open',
      imageUrl: '/src/assets/images/kitchen_indiranagar_biryani_1796207870017.jpg',
      isFeatured: 1,
      items: [
        {
          name: 'Indiranagar Saffron Mutton Dum Handi',
          category: 'Signature Handis',
          description: 'Aged basmati layered with slow-braised lamb, caramelized shallots, and Kashmiri saffron milk.',
          priceInr: 495,
          allergens: ['Dairy', 'Tree Nuts'],
          dietaryTags: ['Gluten Free'],
          isSignature: 1,
          prepMinutes: 28,
        },
        {
          name: 'Jackfruit & Rosewater Subz Biryani',
          category: 'Signature Handis',
          description: 'Tender young jackfruit dum-cooked with mint, fried onions, and star anise in a coconut-milk base.',
          priceInr: 365,
          allergens: ['Tree Nuts'],
          dietaryTags: ['Vegan', 'Gluten Free'],
          isSignature: 1,
          prepMinutes: 24,
        },
        {
          name: 'Charred Pepper Chicken Seekh',
          category: 'Small Plates',
          description: 'Tellicherry peppercorn skewers served with mint-coriander emulsion.',
          priceInr: 320,
          allergens: [],
          dietaryTags: ['Dairy Free', 'Gluten Free'],
          isSignature: 0,
          prepMinutes: 18,
        },
        {
          name: 'Burani Garlic Raita & Salan',
          category: 'Accompaniments',
          description: 'Roasted garlic yogurt paired with slow-simmered peanut and sesame mirchi ka salan.',
          priceInr: 140,
          allergens: ['Dairy', 'Peanuts', 'Sesame'],
          dietaryTags: ['Pure Veg', 'Gluten Free'],
          isSignature: 0,
          prepMinutes: 10,
        },
      ],
    },
    {
      slug: 'vidyarthi-heritage-jayanagar',
      name: 'Jayanagar Tiffin Atelier',
      locality: 'Jayanagar',
      pinCode: '560011',
      cuisine: 'Heritage Karnataka Tiffin & Filter Coffee',
      description: 'Fermented heirloom rice batter griddled in A2 cultured ghee alongside stone-ground chutneys and single-estate Chikmagalur roast.',
      prepMinutes: 18,
      rating: 4.9,
      reviewCount: 342,
      capacityStatus: 'open',
      imageUrl: '/src/assets/images/kitchen_jayanagar_dosa_1796207869380.jpg',
      isFeatured: 1,
      items: [
        {
          name: 'Cultured Ghee Benne Masala Dosa',
          category: 'Cast Iron Griddle',
          description: 'Crisp caramelized red-rice dosa stuffed with turmeric-tempered potato palya and house red garlic chutney.',
          priceInr: 185,
          allergens: ['Dairy'],
          dietaryTags: ['Pure Veg', 'Gluten Free'],
          isSignature: 1,
          prepMinutes: 15,
        },
        {
          name: 'Cold-Pressed Coconut Set Dosa',
          category: 'Cast Iron Griddle',
          description: 'Three spongy fermented dosas prepared in cold-pressed coconut oil with drumstick sambar.',
          priceInr: 165,
          allergens: [],
          dietaryTags: ['Vegan', 'Dairy Free', 'Gluten Free'],
          isSignature: 0,
          prepMinutes: 14,
        },
        {
          name: 'Mallige Idli & Podi Crisp',
          category: 'Steamed Classics',
          description: 'Cloud-soft steamed idlis tossed in toasted lentil-sesame gun powder.',
          priceInr: 145,
          allergens: ['Sesame'],
          dietaryTags: ['Vegan', 'Gluten Free'],
          isSignature: 0,
          prepMinutes: 12,
        },
        {
          name: 'Chikmagalur Brass Davara Filter Coffee',
          category: 'Beverages',
          description: '80:20 Arabica-chicory decoction whisked with farm milk or oat milk option.',
          priceInr: 95,
          allergens: ['Dairy'],
          dietaryTags: ['Pure Veg'],
          isSignature: 1,
          prepMinutes: 8,
        },
      ],
    },
    {
      slug: 'karavali-tide-koramangala',
      name: 'Karavali Tide Kitchen',
      locality: 'Koramangala',
      pinCode: '560034',
      cuisine: 'Mangalorean & Malabar Coastal',
      description: 'Daily-catch seer fish, lacy fermented appams, and Kundapur roasted masala ground fresh each morning in Koramangala 4th Block.',
      prepMinutes: 26,
      rating: 4.8,
      reviewCount: 179,
      capacityStatus: 'open',
      imageUrl: '/src/assets/images/kitchen_koramangala_coastal_1796207870063.jpg',
      isFeatured: 1,
      items: [
        {
          name: 'Kundapur Ghee Roast & Lacy Appam',
          category: 'Coastal Mains',
          description: 'Fiery roasted Byadgi chili and fenugreek masala paired with three lacy fermented rice appams.',
          priceInr: 440,
          allergens: ['Dairy', 'Shellfish'],
          dietaryTags: ['Gluten Free'],
          isSignature: 1,
          prepMinutes: 25,
        },
        {
          name: 'Malabar Coconut Vegetable Stew & Appam',
          category: 'Coastal Mains',
          description: 'First-press coconut milk simmered with curry leaves, green cardamom, and seasonal root vegetables.',
          priceInr: 330,
          allergens: [],
          dietaryTags: ['Vegan', 'Dairy Free', 'Gluten Free'],
          isSignature: 1,
          prepMinutes: 20,
        },
        {
          name: 'Tamarind Seer Fish Curry Bowl',
          category: 'Coastal Mains',
          description: 'Steamed red matta rice topped with kokum-tangy coastal fish curry and pickled shallots.',
          priceInr: 460,
          allergens: ['Shellfish'],
          dietaryTags: ['Dairy Free', 'Gluten Free'],
          isSignature: 0,
          prepMinutes: 24,
        },
        {
          name: 'Roasted Cashew & Soy Pepper Tofu',
          category: 'Small Plates',
          description: 'Crisp organic tofu glazed in crushed black pepper, tamari, and roasted coastal cashews.',
          priceInr: 295,
          allergens: ['Soy', 'Tree Nuts'],
          dietaryTags: ['Vegan'],
          isSignature: 0,
          prepMinutes: 16,
        },
      ],
    },
    {
      slug: 'copper-hearth-hsr',
      name: 'Copper Hearth Bakehouse',
      locality: 'HSR Layout',
      pinCode: '560102',
      cuisine: 'Sourdough Viennoiserie & Craft Roastery',
      description: '36-hour naturally leavened sourdough loaves, cardamom knots, and single-origin cold brews baked in small batches.',
      prepMinutes: 20,
      rating: 4.8,
      reviewCount: 156,
      capacityStatus: 'busy',
      imageUrl: '/src/assets/images/kitchen_hsr_bakery_1796207871430.jpg',
      isFeatured: 0,
      items: [
        {
          name: 'Malabar Cardamom & Pearl Sugar Knot',
          category: 'Morning Bake',
          description: 'Laminated sourdough brioche braided with freshly pounded green cardamom and cultured butter.',
          priceInr: 190,
          allergens: ['Gluten', 'Dairy'],
          dietaryTags: ['Pure Veg'],
          isSignature: 1,
          prepMinutes: 15,
        },
        {
          name: 'Roasted Pistachio & Dark Ganache Tart',
          category: 'Patisserie',
          description: '70% Idukki single-origin dark chocolate tart finished with Iranian pistachios.',
          priceInr: 280,
          allergens: ['Gluten', 'Dairy', 'Tree Nuts'],
          dietaryTags: ['Pure Veg'],
          isSignature: 1,
          prepMinutes: 12,
        },
        {
          name: 'Avocado, Sesame & Chili Crisp Tartine',
          category: 'Savory Plates',
          description: 'Country sourdough toast topped with smashed avocado, toasted white sesame, and charred chili oil.',
          priceInr: 310,
          allergens: ['Gluten', 'Sesame'],
          dietaryTags: ['Vegan'],
          isSignature: 0,
          prepMinutes: 14,
        },
        {
          name: 'Coorg Estate Cascara Cold Brew',
          category: 'Beverages',
          description: '18-hour slow-steeped washed Arabica over clear hand-cut ice.',
          priceInr: 175,
          allergens: [],
          dietaryTags: ['Vegan', 'Gluten Free', 'Dairy Free'],
          isSignature: 0,
          prepMinutes: 5,
        },
      ],
    },
    {
      slug: 'sankey-heirloom-malleshwaram',
      name: 'Sankey Heirloom Pantry',
      locality: 'Malleshwaram',
      pinCode: '560003',
      cuisine: 'Old-Bengaluru Vegetarian Thali',
      description: 'Zero-compromise pure vegetarian kitchen preserving grandmother recipes with clean allergen isolation zones.',
      prepMinutes: 22,
      rating: 4.9,
      reviewCount: 268,
      capacityStatus: 'open',
      imageUrl: '/src/assets/images/kitchen_malleshwaram_thali_1796207871086.jpg',
      isFeatured: 1,
      items: [
        {
          name: 'Malleshwaram Grand Brass Thali',
          category: 'Curated Thalis',
          description: 'Red matta rice, bisibele bath, two seasonal poriyals, kosambari, pepper rasam, curd, and crisp papad.',
          priceInr: 340,
          allergens: ['Dairy'],
          dietaryTags: ['Pure Veg', 'Gluten Free'],
          isSignature: 1,
          prepMinutes: 22,
        },
        {
          name: 'Jain Satvik No-Onion-Garlic Meal Box',
          category: 'Curated Thalis',
          description: 'Prepared on dedicated allergen-isolated cookware with moong dal kosambari, jeera rice, and bottle gourd kootu.',
          priceInr: 325,
          allergens: [],
          dietaryTags: ['Vegan', 'Jain Option', 'Gluten Free', 'Dairy Free'],
          isSignature: 1,
          prepMinutes: 20,
        },
        {
          name: 'Crispy Peanut & Curry Leaf Chikki Bowl',
          category: 'Sweets',
          description: 'Organic Mandya jaggery brittle with roasted peanuts and dry ginger.',
          priceInr: 120,
          allergens: ['Peanuts'],
          dietaryTags: ['Vegan', 'Gluten Free'],
          isSignature: 0,
          prepMinutes: 8,
        },
        {
          name: 'Spiced Kokum & Mint Buttermilk',
          category: 'Beverages',
          description: 'Chilled churned curd tempered with cumin, curry leaf, and grated ginger.',
          priceInr: 90,
          allergens: ['Dairy'],
          dietaryTags: ['Pure Veg', 'Gluten Free'],
          isSignature: 0,
          prepMinutes: 5,
        },
      ],
    },
  ];

  for (const k of kitchensSeed) {
    const res = insertKitchen.run(
      k.slug,
      k.name,
      k.locality,
      k.pinCode,
      k.cuisine,
      k.description,
      k.prepMinutes,
      k.rating,
      k.reviewCount,
      k.capacityStatus,
      k.imageUrl,
      k.isFeatured
    );
    const kitchenId = Number(res.lastInsertRowid);
    for (const item of k.items) {
      insertMenu.run(
        kitchenId,
        item.name,
        item.category,
        item.description,
        item.priceInr,
        JSON.stringify(item.allergens),
        JSON.stringify(item.dietaryTags),
        1,
        item.isSignature,
        item.prepMinutes,
        DISH_IMAGE_BY_NAME[item.name] ?? k.imageUrl
      );
    }
  }

  db.prepare(`
    INSERT INTO customer_profiles (customer_key, full_name, phone, allergies_json, strict_guardrail, dietary_preference)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run('default', 'Aarav Kulkarni', '+91 98450 22190', JSON.stringify(['Peanuts']), 1, 'No preference');

  db.prepare(`
    INSERT INTO saved_addresses (customer_key, label, recipient_name, street_line, locality, pin_code, landmark, is_default)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run('default', 'Home — Indiranagar', 'Aarav Kulkarni', '42, 12th Main Road, HAL 2nd Stage', 'Indiranagar', '560038', 'Near CMH Park', 1);

  db.prepare(`
    INSERT INTO saved_addresses (customer_key, label, recipient_name, street_line, locality, pin_code, landmark, is_default)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run('default', 'Studio — Koramangala', 'Aarav Kulkarni', '18, 1st A Cross, 4th Block', 'Koramangala', '560034', 'Opposite Sony World Junction', 0);

  db.prepare(`INSERT INTO favorites (customer_key, kitchen_id) VALUES (?, ?)`).run('default', 1);
  db.prepare(`INSERT INTO favorites (customer_key, kitchen_id) VALUES (?, ?)`).run('default', 2);

  const order1Res = db.prepare(`
    INSERT INTO orders (
      order_code, customer_key, customer_name, customer_phone, kitchen_id, kitchen_name, locality,
      delivery_address, pin_code, status, delivery_pin, estimated_minutes, subtotal_inr, delivery_fee_inr,
      discount_inr, total_inr, payment_method, coupon_code, eco_delivery, allergy_notes, group_order_code, split_mode, rating, feedback_text
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'SAV-9042',
    'default',
    'Aarav Kulkarni',
    '+91 98450 22190',
    1,
    'Nizam Clay & Saffron',
    'Indiranagar',
    '42, 12th Main Road, HAL 2nd Stage, Indiranagar',
    '560038',
    'preparing',
    '4821',
    18,
    860,
    0,
    0,
    860,
    'UPI',
    null,
    1,
    'Strict Peanut Avoidance — omit salan.',
    null,
    null,
    null,
    null
  );

  const order1Id = Number(order1Res.lastInsertRowid);
  db.prepare(`
    INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price_inr, quantity, participant_name, allergens_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(order1Id, 1, 'Indiranagar Saffron Mutton Dum Handi', 495, 1, null, JSON.stringify(['Dairy', 'Tree Nuts']));
  db.prepare(`
    INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price_inr, quantity, participant_name, allergens_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(order1Id, 2, 'Jackfruit & Rosewater Subz Biryani', 365, 1, null, JSON.stringify(['Tree Nuts']));

  const order2Res = db.prepare(`
    INSERT INTO orders (
      order_code, customer_key, customer_name, customer_phone, kitchen_id, kitchen_name, locality,
      delivery_address, pin_code, status, delivery_pin, estimated_minutes, subtotal_inr, delivery_fee_inr,
      discount_inr, total_inr, payment_method, coupon_code, eco_delivery, allergy_notes, group_order_code, split_mode, rating, feedback_text
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'SAV-8917',
    'default',
    'Aarav Kulkarni',
    '+91 98450 22190',
    2,
    'Jayanagar Tiffin Atelier',
    'Jayanagar',
    '18, 1st A Cross, 4th Block, Koramangala',
    '560034',
    'delivered',
    '1934',
    0,
    465,
    35,
    50,
    450,
    'COD',
    'ZEROWASTE',
    1,
    'No peanuts.',
    null,
    null,
    5,
    'Crisp ghee dosa arrived hot in biodegradable thermal wrap.'
  );

  const order2Id = Number(order2Res.lastInsertRowid);
  db.prepare(`
    INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price_inr, quantity, participant_name, allergens_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(order2Id, 5, 'Cultured Ghee Benne Masala Dosa', 185, 2, null, JSON.stringify(['Dairy']));
  db.prepare(`
    INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price_inr, quantity, participant_name, allergens_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(order2Id, 8, 'Chikmagalur Brass Davara Filter Coffee', 95, 1, null, JSON.stringify(['Dairy']));

  const grpRes = db.prepare(`
    INSERT INTO group_orders (code, title, kitchen_id, host_name, split_mode, status)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run('SAV-BLR-408', 'Indiranagar Design Studio Lunch', 3, 'Aarav Kulkarni', 'itemized', 'open');

  const grpId = Number(grpRes.lastInsertRowid);
  db.prepare(`
    INSERT INTO group_order_items (group_order_id, participant_name, menu_item_id, quantity, allergy_note)
    VALUES (?, ?, ?, ?, ?)
  `).run(grpId, 'Aarav', 10, 1, 'No peanuts');
  db.prepare(`
    INSERT INTO group_order_items (group_order_id, participant_name, menu_item_id, quantity, allergy_note)
    VALUES (?, ?, ?, ?, ?)
  `).run(grpId, 'Meera', 9, 1, 'Extra appam crisp');
}

seedDatabase();

function mapMenuItem(row: Record<string, unknown>): MenuItem {
  const name = String(row.name);
  const rawImg = String(row.image_url || '');
  return {
    id: Number(row.id),
    kitchenId: Number(row.kitchen_id),
    name,
    category: String(row.category),
    description: String(row.description),
    priceInr: Number(row.price_inr),
    allergens: parseJsonArray(row.allergens_json),
    dietaryTags: parseJsonArray(row.dietary_tags_json),
    isAvailable: Number(row.is_available) === 1,
    isSignature: Number(row.is_signature) === 1,
    prepMinutes: Number(row.prep_minutes),
    imageUrl:
      rawImg ||
      DISH_IMAGE_BY_NAME[name] ||
      '/src/assets/images/hero_bengaluru_feast_1796207867965.jpg',
  };
}

export function getOrCreateProfile(customerKey: string): CustomerProfile {
  const existing = db
    .prepare('SELECT * FROM customer_profiles WHERE customer_key = ?')
    .get(customerKey) as Record<string, unknown> | undefined;

  if (existing) {
    return {
      customerKey: String(existing.customer_key),
      fullName: String(existing.full_name),
      phone: String(existing.phone),
      allergies: parseJsonArray(existing.allergies_json),
      strictGuardrail: Number(existing.strict_guardrail) === 1,
      dietaryPreference: String(existing.dietary_preference),
      updatedAt: String(existing.updated_at),
    };
  }

  db.prepare(`
    INSERT INTO customer_profiles (customer_key, full_name, phone, allergies_json, strict_guardrail, dietary_preference)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(customerKey, 'Bengaluru Guest', '+91 98450 00000', '[]', 1, 'No preference');

  return getOrCreateProfile(customerKey);
}

export function updateProfile(
  customerKey: string,
  payload: {
    fullName: string;
    phone: string;
    allergies: string[];
    strictGuardrail: boolean;
    dietaryPreference: string;
  }
): CustomerProfile {
  getOrCreateProfile(customerKey);
  db.prepare(`
    UPDATE customer_profiles
    SET full_name = ?, phone = ?, allergies_json = ?, strict_guardrail = ?, dietary_preference = ?, updated_at = datetime('now')
    WHERE customer_key = ?
  `).run(
    payload.fullName,
    payload.phone,
    JSON.stringify(payload.allergies),
    payload.strictGuardrail ? 1 : 0,
    payload.dietaryPreference,
    customerKey
  );
  return getOrCreateProfile(customerKey);
}

export function listAddresses(customerKey: string): SavedAddress[] {
  const rows = db
    .prepare('SELECT * FROM saved_addresses WHERE customer_key = ? ORDER BY is_default DESC, id DESC')
    .all(customerKey) as Record<string, unknown>[];

  return rows.map((row) => ({
    id: Number(row.id),
    label: String(row.label),
    recipientName: String(row.recipient_name),
    streetLine: String(row.street_line),
    locality: String(row.locality),
    pinCode: String(row.pin_code),
    landmark: String(row.landmark),
    isDefault: Number(row.is_default) === 1,
  }));
}

export function createAddress(
  customerKey: string,
  payload: {
    label: string;
    recipientName: string;
    streetLine: string;
    locality: string;
    pinCode: string;
    landmark: string;
    isDefault: boolean;
  }
): SavedAddress[] {
  if (payload.isDefault) {
    db.prepare('UPDATE saved_addresses SET is_default = 0 WHERE customer_key = ?').run(customerKey);
  }
  db.prepare(`
    INSERT INTO saved_addresses (customer_key, label, recipient_name, street_line, locality, pin_code, landmark, is_default)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    customerKey,
    payload.label,
    payload.recipientName,
    payload.streetLine,
    payload.locality,
    payload.pinCode,
    payload.landmark,
    payload.isDefault ? 1 : 0
  );
  return listAddresses(customerKey);
}

export function setDefaultAddress(customerKey: string, addressId: number): SavedAddress[] {
  db.prepare('UPDATE saved_addresses SET is_default = 0 WHERE customer_key = ?').run(customerKey);
  db.prepare('UPDATE saved_addresses SET is_default = 1 WHERE id = ? AND customer_key = ?').run(addressId, customerKey);
  return listAddresses(customerKey);
}

export function deleteAddress(customerKey: string, addressId: number): SavedAddress[] {
  db.prepare('DELETE FROM saved_addresses WHERE id = ? AND customer_key = ?').run(addressId, customerKey);
  return listAddresses(customerKey);
}

export function toggleFavorite(customerKey: string, kitchenId: number): number[] {
  const existing = db
    .prepare('SELECT id FROM favorites WHERE customer_key = ? AND kitchen_id = ?')
    .get(customerKey, kitchenId) as { id: number } | undefined;

  if (existing) {
    db.prepare('DELETE FROM favorites WHERE id = ?').run(existing.id);
  } else {
    db.prepare('INSERT OR IGNORE INTO favorites (customer_key, kitchen_id) VALUES (?, ?)').run(customerKey, kitchenId);
  }
  return listFavoriteKitchenIds(customerKey);
}

export function listFavoriteKitchenIds(customerKey: string): number[] {
  const rows = db
    .prepare('SELECT kitchen_id FROM favorites WHERE customer_key = ?')
    .all(customerKey) as { kitchen_id: number }[];
  return rows.map((r) => Number(r.kitchen_id));
}

export function listAccounts(): AccountRecord[] {
  const rows = db
    .prepare(
      'SELECT id, full_name, email, phone, role, status, assigned_kitchen_name, created_at FROM accounts ORDER BY id ASC'
    )
    .all() as Record<string, unknown>[];
  return rows.map((row) => ({
    id: Number(row.id),
    fullName: String(row.full_name),
    email: String(row.email),
    phone: String(row.phone),
    role: String(row.role) as AccountRole,
    status: String(row.status) as AccountStatus,
    assignedKitchenName: row.assigned_kitchen_name ? String(row.assigned_kitchen_name) : null,
    createdAt: String(row.created_at),
  }));
}

export function getRoleHints(): RoleHint[] {
  const rows = db
    .prepare(
      "SELECT id, full_name, email, role, assigned_kitchen_name, password_hash FROM accounts WHERE status = 'active' ORDER BY id ASC"
    )
    .all() as Record<string, unknown>[];
  return rows.map((row) => ({
    id: Number(row.id),
    fullName: String(row.full_name),
    email: String(row.email),
    role: String(row.role) as AccountRole,
    assignedKitchenName: row.assigned_kitchen_name ? String(row.assigned_kitchen_name) : null,
    needsPasswordSetup: !row.password_hash,
  }));
}

export function getAccountById(id: number): AuthUser | null {
  const row = db
    .prepare('SELECT id, full_name, email, phone, role, status, assigned_kitchen_name FROM accounts WHERE id = ?')
    .get(id) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    id: Number(row.id),
    fullName: String(row.full_name),
    email: String(row.email),
    phone: String(row.phone),
    role: String(row.role) as AccountRole,
    status: String(row.status) as AccountStatus,
    assignedKitchenName: row.assigned_kitchen_name ? String(row.assigned_kitchen_name) : null,
  };
}

export function getAccountByEmailWithHash(
  email: string
): (AuthUser & { passwordHash: string | null }) | null {
  const row = db
    .prepare(
      'SELECT id, full_name, email, phone, role, status, assigned_kitchen_name, password_hash FROM accounts WHERE lower(email) = lower(?)'
    )
    .get(email.trim()) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    id: Number(row.id),
    fullName: String(row.full_name),
    email: String(row.email),
    phone: String(row.phone),
    role: String(row.role) as AccountRole,
    status: String(row.status) as AccountStatus,
    assignedKitchenName: row.assigned_kitchen_name ? String(row.assigned_kitchen_name) : null,
    passwordHash: row.password_hash ? String(row.password_hash) : null,
  };
}

export function setAccountPasswordHash(accountId: number, passwordHash: string): AuthUser | null {
  const res = db
    .prepare('UPDATE accounts SET password_hash = ? WHERE id = ? AND password_hash IS NULL')
    .run(passwordHash, accountId);
  if (Number(res.changes) === 0) return null;
  return getAccountById(accountId);
}

export function registerAccount(input: {
  fullName: string;
  email: string;
  phone: string;
  role: 'customer' | 'kitchen_staff';
  assignedKitchenName: string | null;
  passwordHash: string;
}): { ok: true; user: AuthUser } | { ok: false; status: number; error: string } {
  const existing = db
    .prepare('SELECT id FROM accounts WHERE lower(email) = lower(?)')
    .get(input.email.trim());
  if (existing) {
    return { ok: false, status: 409, error: 'An account with this email already exists.' };
  }

  const res = db
    .prepare(`
      INSERT INTO accounts (full_name, email, phone, role, status, assigned_kitchen_name, password_hash)
      VALUES (?, ?, ?, ?, 'active', ?, ?)
    `)
    .run(
      input.fullName,
      input.email.trim().toLowerCase(),
      input.phone,
      input.role,
      input.role === 'kitchen_staff' ? input.assignedKitchenName : null,
      input.passwordHash
    );

  const user = getAccountById(Number(res.lastInsertRowid))!;
  return { ok: true, user };
}

export function updateAccount(
  accountId: number,
  payload: { role: AccountRole; status: AccountStatus; assignedKitchenName: string | null }
): AccountRecord | null {
  const existing = db.prepare('SELECT id FROM accounts WHERE id = ?').get(accountId);
  if (!existing) return null;

  db.prepare('UPDATE accounts SET role = ?, status = ?, assigned_kitchen_name = ? WHERE id = ?').run(
    payload.role,
    payload.status,
    payload.assignedKitchenName,
    accountId
  );
  return listAccounts().find((a) => a.id === accountId) ?? null;
}

export function getOrderMeta(orderId: number): { kitchenName: string; customerKey: string } | null {
  const row = db
    .prepare('SELECT kitchen_name, customer_key FROM orders WHERE id = ?')
    .get(orderId) as { kitchen_name: string; customer_key: string } | undefined;
  if (!row) return null;
  return { kitchenName: String(row.kitchen_name), customerKey: String(row.customer_key) };
}

export function getKitchenNameById(kitchenId: number): string | null {
  const row = db
    .prepare('SELECT name FROM kitchens WHERE id = ?')
    .get(kitchenId) as { name: string } | undefined;
  return row ? String(row.name) : null;
}

export function getMenuItemKitchenName(itemId: number): string | null {
  const row = db
    .prepare(`
      SELECT k.name AS kitchen_name
      FROM menu_items m
      JOIN kitchens k ON k.id = m.kitchen_id
      WHERE m.id = ?
    `)
    .get(itemId) as { kitchen_name: string } | undefined;
  return row ? String(row.kitchen_name) : null;
}

export function listKitchens(): Kitchen[] {
  const kitchenRows = db
    .prepare('SELECT * FROM kitchens ORDER BY is_featured DESC, rating DESC, id ASC')
    .all() as Record<string, unknown>[];

  const menuRows = db
    .prepare('SELECT * FROM menu_items ORDER BY is_signature DESC, id ASC')
    .all() as Record<string, unknown>[];

  const menuByKitchen = new Map<number, MenuItem[]>();
  for (const row of menuRows) {
    const item = mapMenuItem(row);
    const list = menuByKitchen.get(item.kitchenId) ?? [];
    list.push(item);
    menuByKitchen.set(item.kitchenId, list);
  }

  return kitchenRows.map((row) => ({
    id: Number(row.id),
    slug: String(row.slug),
    name: String(row.name),
    locality: String(row.locality),
    pinCode: String(row.pin_code),
    cuisine: String(row.cuisine),
    description: String(row.description),
    prepMinutes: Number(row.prep_minutes),
    rating: Number(row.rating),
    reviewCount: Number(row.review_count),
    capacityStatus: String(row.capacity_status) as CapacityStatus,
    imageUrl: String(row.image_url),
    isFeatured: Number(row.is_featured) === 1,
    menuItems: menuByKitchen.get(Number(row.id)) ?? [],
  }));
}

export function listOrders(): OrderRecord[] {
  const orderRows = db
    .prepare('SELECT * FROM orders ORDER BY id DESC')
    .all() as Record<string, unknown>[];
  const itemRows = db
    .prepare('SELECT * FROM order_items ORDER BY id ASC')
    .all() as Record<string, unknown>[];

  const itemsByOrder = new Map<number, OrderItem[]>();
  for (const r of itemRows) {
    const orderId = Number(r.order_id);
    const list = itemsByOrder.get(orderId) ?? [];
    list.push({
      id: Number(r.id),
      menuItemId: Number(r.menu_item_id),
      itemName: String(r.item_name),
      unitPriceInr: Number(r.unit_price_inr),
      quantity: Number(r.quantity),
      participantName: r.participant_name ? String(r.participant_name) : null,
      allergens: parseJsonArray(r.allergens_json),
    });
    itemsByOrder.set(orderId, list);
  }

  return orderRows.map((row) => ({
    id: Number(row.id),
    orderCode: String(row.order_code),
    customerName: String(row.customer_name),
    customerPhone: String(row.customer_phone),
    kitchenId: Number(row.kitchen_id),
    kitchenName: String(row.kitchen_name),
    locality: String(row.locality),
    deliveryAddress: String(row.delivery_address),
    pinCode: String(row.pin_code),
    status: String(row.status) as OrderStatus,
    deliveryPin: String(row.delivery_pin),
    estimatedMinutes: Number(row.estimated_minutes),
    subtotalInr: Number(row.subtotal_inr),
    deliveryFeeInr: Number(row.delivery_fee_inr),
    discountInr: Number(row.discount_inr ?? 0),
    totalInr: Number(row.total_inr),
    paymentMethod: (String(row.payment_method || 'COD') as PaymentMethod),
    couponCode: row.coupon_code ? String(row.coupon_code) : null,
    ecoDelivery: Number(row.eco_delivery ?? 1) === 1,
    allergyNotes: String(row.allergy_notes),
    groupOrderCode: row.group_order_code ? String(row.group_order_code) : null,
    splitMode: row.split_mode ? (String(row.split_mode) as SplitMode) : null,
    rating: row.rating !== null ? Number(row.rating) : null,
    feedbackText: row.feedback_text ? String(row.feedback_text) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    items: itemsByOrder.get(Number(row.id)) ?? [],
  }));
}

export function listGroupOrders(): GroupOrder[] {
  const grpRows = db
    .prepare(`
      SELECT g.*, k.name AS kitchen_name
      FROM group_orders g
      JOIN kitchens k ON k.id = g.kitchen_id
      ORDER BY g.id DESC
    `)
    .all() as Record<string, unknown>[];

  const itemRows = db
    .prepare(`
      SELECT gi.*, m.name AS item_name, m.price_inr AS unit_price_inr, m.allergens_json
      FROM group_order_items gi
      JOIN menu_items m ON m.id = gi.menu_item_id
      ORDER BY gi.id ASC
    `)
    .all() as Record<string, unknown>[];

  const itemsByGrp = new Map<number, GroupOrderItem[]>();
  for (const r of itemRows) {
    const grpId = Number(r.group_order_id);
    const list = itemsByGrp.get(grpId) ?? [];
    list.push({
      id: Number(r.id),
      participantName: String(r.participant_name),
      menuItemId: Number(r.menu_item_id),
      itemName: String(r.item_name),
      unitPriceInr: Number(r.unit_price_inr),
      quantity: Number(r.quantity),
      allergens: parseJsonArray(r.allergens_json),
      allergyNote: String(r.allergy_note),
    });
    itemsByGrp.set(grpId, list);
  }

  return grpRows.map((row) => ({
    id: Number(row.id),
    code: String(row.code),
    title: String(row.title),
    kitchenId: Number(row.kitchen_id),
    kitchenName: String(row.kitchen_name),
    hostName: String(row.host_name),
    splitMode: String(row.split_mode) as SplitMode,
    status: String(row.status) as 'open' | 'locked' | 'ordered',
    createdAt: String(row.created_at),
    items: itemsByGrp.get(Number(row.id)) ?? [],
  }));
}

export function placeOrder(input: {
  customerKey: string;
  customerName: string;
  customerPhone: string;
  kitchenId: number;
  deliveryAddress: string;
  pinCode: string;
  allergyNotes: string;
  acknowledgeAllergenWarning: boolean;
  paymentMethod?: PaymentMethod;
  couponCode?: string | null;
  ecoDelivery?: boolean;
  groupOrderCode?: string | null;
  splitMode?: SplitMode | null;
  items: { menuItemId: number; quantity: number; participantName?: string | null }[];
}): { ok: true; order: OrderRecord } | { ok: false; status: number; error: string } {
  const kitchen = db
    .prepare('SELECT * FROM kitchens WHERE id = ?')
    .get(input.kitchenId) as Record<string, unknown> | undefined;

  if (!kitchen) {
    return { ok: false, status: 404, error: 'Selected kitchen not found.' };
  }
  if (String(kitchen.capacity_status) === 'paused') {
    return { ok: false, status: 400, error: 'This kitchen has paused incoming orders right now.' };
  }

  const profile = getOrCreateProfile(input.customerKey);
  const userAllergies = new Set(profile.allergies.map((a) => a.toLowerCase()));

  const resolvedItems: {
    menuItemId: number;
    itemName: string;
    unitPriceInr: number;
    quantity: number;
    participantName: string | null;
    allergens: string[];
  }[] = [];

  const allergenConflicts: string[] = [];

  for (const reqItem of input.items) {
    const dbItem = db
      .prepare('SELECT * FROM menu_items WHERE id = ? AND kitchen_id = ?')
      .get(reqItem.menuItemId, input.kitchenId) as Record<string, unknown> | undefined;

    if (!dbItem) {
      return { ok: false, status: 400, error: 'One or more dishes do not belong to the selected kitchen.' };
    }
    if (Number(dbItem.is_available) !== 1) {
      return { ok: false, status: 400, error: `"${String(dbItem.name)}" is currently sold out.` };
    }

    const allergens = parseJsonArray(dbItem.allergens_json);
    const matching = allergens.filter((a) => userAllergies.has(a.toLowerCase()));
    if (matching.length > 0) {
      allergenConflicts.push(`${String(dbItem.name)} (${matching.join(', ')})`);
    }

    resolvedItems.push({
      menuItemId: Number(dbItem.id),
      itemName: String(dbItem.name),
      unitPriceInr: Number(dbItem.price_inr),
      quantity: reqItem.quantity,
      participantName: reqItem.participantName ?? null,
      allergens,
    });
  }

  if (profile.strictGuardrail && allergenConflicts.length > 0 && !input.acknowledgeAllergenWarning) {
    return {
      ok: false,
      status: 400,
      error: `Allergy Guardrail blocked checkout: ${allergenConflicts.join('; ')}. Confirm acknowledgment or adjust your bag.`,
    };
  }

  const subtotalInr = resolvedItems.reduce((sum, i) => sum + i.unitPriceInr * i.quantity, 0);
  const couponResult = computeCouponDiscount(input.couponCode, subtotalInr);
  if (!couponResult.valid) {
    return { ok: false, status: 400, error: couponResult.error ?? 'Invalid coupon.' };
  }

  const deliveryFeeInr = subtotalInr >= 600 ? 0 : 35;
  const totalInr = Math.max(0, subtotalInr + deliveryFeeInr - couponResult.discountInr);
  const orderCode = `SAV-${Math.floor(1000 + Math.random() * 8999)}`;
  const deliveryPin = String(Math.floor(1000 + Math.random() * 8999));
  const prepMinutes = Number(kitchen.prep_minutes) + (String(kitchen.capacity_status) === 'busy' ? 10 : 0);
  const paymentMethod: PaymentMethod = input.paymentMethod === 'UPI' ? 'UPI' : 'COD';
  const ecoDelivery = input.ecoDelivery !== false;

  db.exec('BEGIN');
  try {
    const insertRes = db.prepare(`
      INSERT INTO orders (
        order_code, customer_key, customer_name, customer_phone, kitchen_id, kitchen_name, locality,
        delivery_address, pin_code, status, delivery_pin, estimated_minutes, subtotal_inr, delivery_fee_inr,
        discount_inr, total_inr, payment_method, coupon_code, eco_delivery, allergy_notes, group_order_code, split_mode
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'placed', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      orderCode,
      input.customerKey,
      input.customerName,
      input.customerPhone,
      input.kitchenId,
      String(kitchen.name),
      String(kitchen.locality),
      input.deliveryAddress,
      input.pinCode,
      deliveryPin,
      prepMinutes,
      subtotalInr,
      deliveryFeeInr,
      couponResult.discountInr,
      totalInr,
      paymentMethod,
      couponResult.normalizedCode,
      ecoDelivery ? 1 : 0,
      input.allergyNotes,
      input.groupOrderCode ?? null,
      input.splitMode ?? null
    );

    const orderId = Number(insertRes.lastInsertRowid);
    const insertOrderItem = db.prepare(`
      INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price_inr, quantity, participant_name, allergens_json)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    for (const item of resolvedItems) {
      insertOrderItem.run(
        orderId,
        item.menuItemId,
        item.itemName,
        item.unitPriceInr,
        item.quantity,
        item.participantName,
        JSON.stringify(item.allergens)
      );
    }

    if (input.groupOrderCode) {
      db.prepare(`UPDATE group_orders SET status = 'ordered' WHERE code = ?`).run(input.groupOrderCode);
    }

    db.exec('COMMIT');
    const created = listOrders().find((o) => o.id === orderId)!;
    return { ok: true, order: created };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function updateOrderStatus(orderId: number, status: OrderStatus): OrderRecord | null {
  const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as Record<string, unknown> | undefined;
  if (!existing) return null;

  const etaMap: Record<OrderStatus, number> = {
    placed: 32,
    accepted: 25,
    preparing: 18,
    out_for_delivery: 9,
    delivered: 0,
    cancelled: 0,
  };

  db.prepare(`
    UPDATE orders
    SET status = ?, estimated_minutes = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(status, etaMap[status], orderId);

  return listOrders().find((o) => o.id === orderId) ?? null;
}

export function cancelOrder(
  orderId: number
): { ok: true; order: OrderRecord } | { ok: false; status: number; error: string } {
  const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as Record<string, unknown> | undefined;
  if (!existing) return { ok: false, status: 404, error: 'Order not found.' };

  const currentStatus = String(existing.status) as OrderStatus;
  if (currentStatus !== 'placed' && currentStatus !== 'accepted') {
    return {
      ok: false,
      status: 400,
      error: 'Cancellation policy: this order is already in preparation or dispatched and cannot be cancelled.',
    };
  }

  db.prepare(`
    UPDATE orders
    SET status = 'cancelled', estimated_minutes = 0, updated_at = datetime('now')
    WHERE id = ?
  `).run(orderId);

  return { ok: true, order: listOrders().find((o) => o.id === orderId)! };
}

export function submitOrderFeedback(
  orderId: number,
  rating: number,
  feedbackText: string
): OrderRecord | null {
  const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as Record<string, unknown> | undefined;
  if (!existing) return null;

  db.exec('BEGIN');
  try {
    db.prepare(`
      UPDATE orders SET rating = ?, feedback_text = ?, updated_at = datetime('now') WHERE id = ?
    `).run(rating, feedbackText, orderId);

    const kitchenId = Number(existing.kitchen_id);
    const kitchen = db.prepare('SELECT rating, review_count FROM kitchens WHERE id = ?').get(kitchenId) as
      | { rating: number; review_count: number }
      | undefined;

    if (kitchen) {
      const nextCount = kitchen.review_count + 1;
      const nextRating = Number(((kitchen.rating * kitchen.review_count + rating) / nextCount).toFixed(2));
      db.prepare('UPDATE kitchens SET rating = ?, review_count = ? WHERE id = ?').run(
        nextRating,
        nextCount,
        kitchenId
      );
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return listOrders().find((o) => o.id === orderId) ?? null;
}

export function createGroupOrder(input: {
  title: string;
  kitchenId: number;
  hostName: string;
  splitMode: SplitMode;
}): GroupOrder | null {
  const kitchen = db.prepare('SELECT id FROM kitchens WHERE id = ?').get(input.kitchenId);
  if (!kitchen) return null;

  const code = `SAV-BLR-${Math.floor(100 + Math.random() * 899)}`;
  const res = db.prepare(`
    INSERT INTO group_orders (code, title, kitchen_id, host_name, split_mode, status)
    VALUES (?, ?, ?, ?, ?, 'open')
  `).run(code, input.title, input.kitchenId, input.hostName, input.splitMode);

  const id = Number(res.lastInsertRowid);
  return listGroupOrders().find((g) => g.id === id) ?? null;
}

export function addGroupOrderItem(
  code: string,
  input: { participantName: string; menuItemId: number; quantity: number; allergyNote: string }
): { ok: true; groupOrder: GroupOrder } | { ok: false; status: number; error: string } {
  const grp = db.prepare('SELECT * FROM group_orders WHERE code = ?').get(code) as Record<string, unknown> | undefined;
  if (!grp) return { ok: false, status: 404, error: 'Group order session not found.' };
  if (String(grp.status) !== 'open') {
    return { ok: false, status: 400, error: 'This group order is already finalized.' };
  }

  const menuItem = db
    .prepare('SELECT * FROM menu_items WHERE id = ? AND kitchen_id = ?')
    .get(input.menuItemId, Number(grp.kitchen_id)) as Record<string, unknown> | undefined;
  if (!menuItem) {
    return { ok: false, status: 400, error: 'Dish does not belong to this group order kitchen.' };
  }
  if (Number(menuItem.is_available) !== 1) {
    return { ok: false, status: 400, error: 'This dish is currently unavailable.' };
  }

  db.prepare(`
    INSERT INTO group_order_items (group_order_id, participant_name, menu_item_id, quantity, allergy_note)
    VALUES (?, ?, ?, ?, ?)
  `).run(Number(grp.id), input.participantName, input.menuItemId, input.quantity, input.allergyNote);

  const updated = listGroupOrders().find((g) => g.code === code)!;
  return { ok: true, groupOrder: updated };
}

export function removeGroupOrderItem(code: string, itemId: number): GroupOrder | null {
  const grp = db.prepare('SELECT id, status FROM group_orders WHERE code = ?').get(code) as
    | { id: number; status: string }
    | undefined;
  if (!grp || grp.status !== 'open') return null;

  db.prepare('DELETE FROM group_order_items WHERE id = ? AND group_order_id = ?').run(itemId, grp.id);
  return listGroupOrders().find((g) => g.code === code) ?? null;
}

export function updateGroupOrderSplitMode(code: string, splitMode: SplitMode): GroupOrder | null {
  const grp = db.prepare('SELECT id FROM group_orders WHERE code = ?').get(code) as { id: number } | undefined;
  if (!grp) return null;

  db.prepare('UPDATE group_orders SET split_mode = ? WHERE id = ?').run(splitMode, grp.id);
  return listGroupOrders().find((g) => g.code === code) ?? null;
}

export function updateKitchenCapacity(kitchenId: number, capacityStatus: CapacityStatus): Kitchen | null {
  const existing = db.prepare('SELECT id FROM kitchens WHERE id = ?').get(kitchenId);
  if (!existing) return null;

  db.prepare('UPDATE kitchens SET capacity_status = ? WHERE id = ?').run(capacityStatus, kitchenId);
  return listKitchens().find((k) => k.id === kitchenId) ?? null;
}

export function updateKitchen(
  kitchenId: number,
  input: {
    name: string;
    locality: string;
    pinCode: string;
    cuisine: string;
    description: string;
    prepMinutes: number;
    capacityStatus: CapacityStatus;
  }
): Kitchen | null {
  const existing = db.prepare('SELECT id FROM kitchens WHERE id = ?').get(kitchenId);
  if (!existing) return null;

  db.prepare(`
    UPDATE kitchens
    SET name = ?, locality = ?, pin_code = ?, cuisine = ?, description = ?, prep_minutes = ?, capacity_status = ?
    WHERE id = ?
  `).run(
    input.name,
    input.locality,
    input.pinCode,
    input.cuisine,
    input.description,
    input.prepMinutes,
    input.capacityStatus,
    kitchenId
  );

  return listKitchens().find((k) => k.id === kitchenId) ?? null;
}

export function addMenuItem(
  kitchenId: number,
  input: {
    name: string;
    category: string;
    description: string;
    priceInr: number;
    allergens: string[];
    dietaryTags: string[];
    prepMinutes: number;
    imageUrl?: string;
  }
): MenuItem | null {
  const existing = db
    .prepare('SELECT id, image_url FROM kitchens WHERE id = ?')
    .get(kitchenId) as { id: number; image_url: string } | undefined;
  if (!existing) return null;

  const img =
    (input.imageUrl && input.imageUrl.trim()) ||
    existing.image_url ||
    '/src/assets/images/hero_bengaluru_feast_1796207867965.jpg';

  const res = db.prepare(`
    INSERT INTO menu_items (kitchen_id, name, category, description, price_inr, allergens_json, dietary_tags_json, is_available, is_signature, prep_minutes, image_url)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)
  `).run(
    kitchenId,
    input.name,
    input.category,
    input.description,
    input.priceInr,
    JSON.stringify(input.allergens),
    JSON.stringify(input.dietaryTags),
    input.prepMinutes,
    img
  );

  const row = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(Number(res.lastInsertRowid)) as Record<
    string,
    unknown
  >;
  return mapMenuItem(row);
}

export function updateMenuItem(
  itemId: number,
  input: {
    name: string;
    category: string;
    description: string;
    priceInr: number;
    allergens: string[];
    prepMinutes: number;
    isAvailable: boolean;
    imageUrl?: string;
  }
): MenuItem | null {
  const existing = db
    .prepare('SELECT id, image_url FROM menu_items WHERE id = ?')
    .get(itemId) as { id: number; image_url: string } | undefined;
  if (!existing) return null;

  const img = (input.imageUrl && input.imageUrl.trim()) || existing.image_url || '';

  db.prepare(`
    UPDATE menu_items
    SET name = ?, category = ?, description = ?, price_inr = ?, allergens_json = ?, prep_minutes = ?, is_available = ?, image_url = ?
    WHERE id = ?
  `).run(
    input.name,
    input.category,
    input.description,
    input.priceInr,
    JSON.stringify(input.allergens),
    input.prepMinutes,
    input.isAvailable ? 1 : 0,
    img,
    itemId
  );

  const row = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(itemId) as Record<string, unknown>;
  return mapMenuItem(row);
}

export function deleteMenuItem(itemId: number): boolean {
  const res = db.prepare('DELETE FROM menu_items WHERE id = ?').run(itemId);
  return Number(res.changes) > 0;
}

export function toggleMenuItemAvailability(itemId: number, isAvailable: boolean): MenuItem | null {
  const existing = db.prepare('SELECT id FROM menu_items WHERE id = ?').get(itemId);
  if (!existing) return null;

  db.prepare('UPDATE menu_items SET is_available = ? WHERE id = ?').run(isAvailable ? 1 : 0, itemId);
  const row = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(itemId) as Record<string, unknown>;
  return mapMenuItem(row);
}

export function onboardKitchen(input: {
  name: string;
  locality: string;
  pinCode: string;
  cuisine: string;
  description: string;
  prepMinutes: number;
}): Kitchen {
  const slugBase = input.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const slug = `${slugBase}-${Math.floor(100 + Math.random() * 899)}`;

  const res = db.prepare(`
    INSERT INTO kitchens (slug, name, locality, pin_code, cuisine, description, prep_minutes, rating, review_count, capacity_status, image_url, is_featured)
    VALUES (?, ?, ?, ?, ?, ?, ?, 4.7, 1, 'open', ?, 0)
  `).run(
    slug,
    input.name,
    input.locality,
    input.pinCode,
    input.cuisine,
    input.description,
    input.prepMinutes,
    '/src/assets/images/kitchen_malleshwaram_thali_1796207871086.jpg'
  );

  const kitchenId = Number(res.lastInsertRowid);
  return listKitchens().find((k) => k.id === kitchenId)!;
}

export function listCustomerKeysByOrder(): Map<number, string> {
  const rows = db.prepare('SELECT id, customer_key FROM orders').all() as { id: number; customer_key: string }[];
  return new Map(rows.map((r) => [Number(r.id), String(r.customer_key)]));
}

export function getBootstrapData(customerKey: string, currentUser: AuthUser | null = null): BootstrapPayload {
  const kitchens = listKitchens();
  const profile = getOrCreateProfile(customerKey);
  const addresses = listAddresses(customerKey);
  const favoriteKitchenIds = listFavoriteKitchenIds(customerKey);
  const allOrders = listOrders();
  const orderCustomerKeys = listCustomerKeysByOrder();
  const groupOrders = listGroupOrders();

  let orders: OrderRecord[] = [];
  if (currentUser?.role === 'admin') {
    orders = allOrders;
  } else if (currentUser?.role === 'kitchen_staff') {
    orders = currentUser.assignedKitchenName
      ? allOrders.filter((o) => o.kitchenName === currentUser.assignedKitchenName)
      : allOrders;
  } else if (currentUser?.role === 'customer') {
    orders = allOrders.filter((o) => orderCustomerKeys.get(o.id) === customerKey);
  } else {
    orders = [];
  }

  const accounts = currentUser?.role === 'admin' ? listAccounts() : [];

  const metricsRows = db
    .prepare(`
      SELECT
        k.id AS kitchen_id,
        k.name AS kitchen_name,
        k.locality,
        k.rating,
        k.capacity_status,
        COUNT(CASE WHEN o.status != 'cancelled' THEN 1 END) AS order_count,
        COALESCE(SUM(CASE WHEN o.status != 'cancelled' THEN o.total_inr ELSE 0 END), 0) AS gross_revenue_inr
      FROM kitchens k
      LEFT JOIN orders o ON o.kitchen_id = k.id
      GROUP BY k.id
      ORDER BY gross_revenue_inr DESC, k.id ASC
    `)
    .all() as Record<string, unknown>[];

  const scopedKitchenMetrics: KitchenMetric[] =
    currentUser?.role === 'admin'
      ? metricsRows.map((r) => ({
          kitchenId: Number(r.kitchen_id),
          kitchenName: String(r.kitchen_name),
          locality: String(r.locality),
          orderCount: Number(r.order_count),
          grossRevenueInr: Number(r.gross_revenue_inr),
          rating: Number(r.rating),
          capacityStatus: String(r.capacity_status) as CapacityStatus,
        }))
      : currentUser?.role === 'kitchen_staff'
      ? metricsRows
          .filter((r) => !currentUser.assignedKitchenName || String(r.kitchen_name) === currentUser.assignedKitchenName)
          .map((r) => ({
            kitchenId: Number(r.kitchen_id),
            kitchenName: String(r.kitchen_name),
            locality: String(r.locality),
            orderCount: Number(r.order_count),
            grossRevenueInr: Number(r.gross_revenue_inr),
            rating: Number(r.rating),
            capacityStatus: String(r.capacity_status) as CapacityStatus,
          }))
      : [];

  const nonCancelled = orders.filter((o) => o.status !== 'cancelled');
  const activeOrders = orders.filter((o) => o.status !== 'delivered' && o.status !== 'cancelled').length;
  const grossRevenueInr = nonCancelled.reduce((sum, o) => sum + o.totalInr, 0);
  const ecoOrdersCount = nonCancelled.filter((o) => o.ecoDelivery).length;
  const allergyFlaggedCount = nonCancelled.filter((o) => o.allergyNotes.trim().length > 0).length;

  return {
    currentUser,
    storageDriver: 'sqlite',
    kitchens,
    profile,
    addresses,
    favoriteKitchenIds,
    orders,
    groupOrders,
    accounts,
    metrics: {
      totalOrders: nonCancelled.length,
      activeOrders,
      grossRevenueInr,
      ecoOrdersCount,
      allergyFlaggedCount,
      kitchenMetrics: scopedKitchenMetrics,
    },
  };
}
