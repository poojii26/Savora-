import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  computeCouponDiscount,
  listCustomerKeysByOrder as listSqliteOrderCustomerKeys,
  listGroupOrders as listSqliteGroupOrders,
  listOrders as listSqliteOrders,
} from './db.ts';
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

function parseArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.map(String);
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function cleanEnvValue(val: string | undefined): string {
  if (!val) return '';
  return val.trim().replace(/^["']|["']$/g, '').trim();
}

function resolveSupabaseEnv(): { url: string; key: string } {
  const url = cleanEnvValue(
    process.env.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL
  ).replace(/\/+$/, '');
  const key = cleanEnvValue(
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_SECRET_KEY ||
      process.env.SUPABASE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY
  );
  return { url, key };
}

export function getSupabaseEnvDiagnostics(): {
  hasUrl: boolean;
  hasValidUrl: boolean;
  hasKey: boolean;
} {
  const { url, key } = resolveSupabaseEnv();
  return {
    hasUrl: url.length > 0,
    hasValidUrl: url.startsWith('https://'),
    hasKey: key.length > 0,
  };
}

export function detectSupabaseKeyRole(): 'service_role' | 'anon' | 'unknown' | 'unconfigured' {
  const { url, key } = resolveSupabaseEnv();
  if (!url || !key || !url.startsWith('https://')) return 'unconfigured';
  if (key.startsWith('sb_secret_')) return 'service_role';
  if (key.startsWith('sb_publishable_')) return 'anon';
  const parts = key.split('.');
  if (parts.length === 3 && parts[1]) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
        role?: unknown;
      };
      if (payload.role === 'service_role') return 'service_role';
      if (payload.role === 'anon') return 'anon';
    } catch {
      return 'unknown';
    }
  }
  return 'unknown';
}

export function createSupabaseClientIfConfigured(): SupabaseClient | null {
  const { url, key } = resolveSupabaseEnv();
  if (!url || !key || !url.startsWith('https://')) {
    return null;
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export class SupabaseStore {
  private client: SupabaseClient;
  private seeded = false;

  constructor(client: SupabaseClient) {
    this.client = client;
  }

  async getDiagnostics(): Promise<{
    keyRole: 'service_role' | 'anon' | 'unknown' | 'unconfigured';
    counts: {
      kitchens: number;
      menuItems: number;
      accounts: number;
      orders: number;
      orderItems: number;
      groupOrders: number;
      customerProfiles: number;
      savedAddresses: number;
      favorites: number;
    };
  }> {
    await this.ensureSeeded();
    const tables = [
      'kitchens',
      'menu_items',
      'accounts',
      'orders',
      'order_items',
      'group_orders',
      'customer_profiles',
      'saved_addresses',
      'favorites',
    ] as const;

    const results = await Promise.all(
      tables.map((t) => this.client.from(t).select('*', { count: 'exact', head: true }))
    );

    const getCount = (idx: number): number => {
      const res = results[idx];
      if (res.error) throw new Error(`${tables[idx]} count failed: ${res.error.message}`);
      return res.count ?? 0;
    };

    return {
      keyRole: detectSupabaseKeyRole(),
      counts: {
        kitchens: getCount(0),
        menuItems: getCount(1),
        accounts: getCount(2),
        orders: getCount(3),
        orderItems: getCount(4),
        groupOrders: getCount(5),
        customerProfiles: getCount(6),
        savedAddresses: getCount(7),
        favorites: getCount(8),
      },
    };
  }

  async ensureSeeded(): Promise<void> {
    if (this.seeded) return;
    const { data, error } = await this.client.from('kitchens').select('id').limit(1);
    if (error) {
      throw new Error(`Supabase readiness check failed: ${error.message}`);
    }
    if (data && data.length > 0) {
      await this.syncLocalHistoryToSupabase();
      this.seeded = true;
      return;
    }

    const seedKitchens = [
      {
        slug: 'nizam-clay-indiranagar',
        name: 'Nizam Clay & Saffron',
        locality: 'Indiranagar',
        pin_code: '560038',
        cuisine: 'Deccan Dum Biryani & Kebabs',
        description:
          'Slow-cooked earthen handi biryanis sealed with heirloom saffron, toasted nuts, and cold-pressed spices on 100 Feet Road.',
        prep_minutes: 28,
        rating: 4.9,
        review_count: 214,
        capacity_status: 'open',
        image_url: '/src/assets/images/kitchen_indiranagar_biryani_1796207870017.jpg',
        is_featured: true,
        items: [
          {
            name: 'Indiranagar Saffron Mutton Dum Handi',
            category: 'Signature Handis',
            description:
              'Aged basmati layered with slow-braised lamb, caramelized shallots, and Kashmiri saffron milk.',
            price_inr: 495,
            allergens_json: ['Dairy', 'Tree Nuts'],
            dietary_tags_json: ['Gluten Free'],
            is_signature: true,
            prep_minutes: 28,
          },
          {
            name: 'Jackfruit & Rosewater Subz Biryani',
            category: 'Signature Handis',
            description:
              'Tender young jackfruit dum-cooked with mint, fried onions, and star anise in a coconut-milk base.',
            price_inr: 365,
            allergens_json: ['Tree Nuts'],
            dietary_tags_json: ['Vegan', 'Gluten Free'],
            is_signature: true,
            prep_minutes: 24,
          },
          {
            name: 'Charred Pepper Chicken Seekh',
            category: 'Small Plates',
            description: 'Tellicherry peppercorn skewers served with mint-coriander emulsion.',
            price_inr: 320,
            allergens_json: [],
            dietary_tags_json: ['Dairy Free', 'Gluten Free'],
            is_signature: false,
            prep_minutes: 18,
          },
          {
            name: 'Burani Garlic Raita & Salan',
            category: 'Accompaniments',
            description: 'Roasted garlic yogurt paired with slow-simmered peanut and sesame mirchi ka salan.',
            price_inr: 140,
            allergens_json: ['Dairy', 'Peanuts', 'Sesame'],
            dietary_tags_json: ['Pure Veg', 'Gluten Free'],
            is_signature: false,
            prep_minutes: 10,
          },
        ],
      },
      {
        slug: 'vidyarthi-heritage-jayanagar',
        name: 'Jayanagar Tiffin Atelier',
        locality: 'Jayanagar',
        pin_code: '560011',
        cuisine: 'Heritage Karnataka Tiffin & Filter Coffee',
        description:
          'Fermented heirloom rice batter griddled in A2 cultured ghee alongside stone-ground chutneys and single-estate Chikmagalur roast.',
        prep_minutes: 18,
        rating: 4.9,
        review_count: 342,
        capacity_status: 'open',
        image_url: '/src/assets/images/kitchen_jayanagar_dosa_1796207869380.jpg',
        is_featured: true,
        items: [
          {
            name: 'Cultured Ghee Benne Masala Dosa',
            category: 'Cast Iron Griddle',
            description:
              'Crisp caramelized red-rice dosa stuffed with turmeric-tempered potato palya and house red garlic chutney.',
            price_inr: 185,
            allergens_json: ['Dairy'],
            dietary_tags_json: ['Pure Veg', 'Gluten Free'],
            is_signature: true,
            prep_minutes: 15,
          },
          {
            name: 'Cold-Pressed Coconut Set Dosa',
            category: 'Cast Iron Griddle',
            description:
              'Three spongy fermented dosas prepared in cold-pressed coconut oil with drumstick sambar.',
            price_inr: 165,
            allergens_json: [],
            dietary_tags_json: ['Vegan', 'Dairy Free', 'Gluten Free'],
            is_signature: false,
            prep_minutes: 14,
          },
          {
            name: 'Mallige Idli & Podi Crisp',
            category: 'Steamed Classics',
            description: 'Cloud-soft steamed idlis tossed in toasted lentil-sesame gun powder.',
            price_inr: 145,
            allergens_json: ['Sesame'],
            dietary_tags_json: ['Vegan', 'Gluten Free'],
            is_signature: false,
            prep_minutes: 12,
          },
          {
            name: 'Chikmagalur Brass Davara Filter Coffee',
            category: 'Beverages',
            description: '80:20 Arabica-chicory decoction whisked with farm milk or oat milk option.',
            price_inr: 95,
            allergens_json: ['Dairy'],
            dietary_tags_json: ['Pure Veg'],
            is_signature: true,
            prep_minutes: 8,
          },
        ],
      },
      {
        slug: 'karavali-tide-koramangala',
        name: 'Karavali Tide Kitchen',
        locality: 'Koramangala',
        pin_code: '560034',
        cuisine: 'Mangalorean & Malabar Coastal',
        description:
          'Daily-catch seer fish, lacy fermented appams, and Kundapur roasted masala ground fresh each morning in Koramangala 4th Block.',
        prep_minutes: 26,
        rating: 4.8,
        review_count: 179,
        capacity_status: 'open',
        image_url: '/src/assets/images/kitchen_koramangala_coastal_1796207870063.jpg',
        is_featured: true,
        items: [
          {
            name: 'Kundapur Ghee Roast & Lacy Appam',
            category: 'Coastal Mains',
            description:
              'Fiery roasted Byadgi chili and fenugreek masala paired with three lacy fermented rice appams.',
            price_inr: 440,
            allergens_json: ['Dairy', 'Shellfish'],
            dietary_tags_json: ['Gluten Free'],
            is_signature: true,
            prep_minutes: 25,
          },
          {
            name: 'Malabar Coconut Vegetable Stew & Appam',
            category: 'Coastal Mains',
            description:
              'First-press coconut milk simmered with curry leaves, green cardamom, and seasonal root vegetables.',
            price_inr: 330,
            allergens_json: [],
            dietary_tags_json: ['Vegan', 'Dairy Free', 'Gluten Free'],
            is_signature: true,
            prep_minutes: 20,
          },
          {
            name: 'Tamarind Seer Fish Curry Bowl',
            category: 'Coastal Mains',
            description: 'Steamed red matta rice topped with kokum-tangy coastal fish curry and pickled shallots.',
            price_inr: 460,
            allergens_json: ['Shellfish'],
            dietary_tags_json: ['Dairy Free', 'Gluten Free'],
            is_signature: false,
            prep_minutes: 24,
          },
          {
            name: 'Roasted Cashew & Soy Pepper Tofu',
            category: 'Small Plates',
            description: 'Crisp organic tofu glazed in crushed black pepper, tamari, and roasted coastal cashews.',
            price_inr: 295,
            allergens_json: ['Soy', 'Tree Nuts'],
            dietary_tags_json: ['Vegan'],
            is_signature: false,
            prep_minutes: 16,
          },
        ],
      },
      {
        slug: 'copper-hearth-hsr',
        name: 'Copper Hearth Bakehouse',
        locality: 'HSR Layout',
        pin_code: '560102',
        cuisine: 'Sourdough Viennoiserie & Craft Roastery',
        description:
          '36-hour naturally leavened sourdough loaves, cardamom knots, and single-origin cold brews baked in small batches.',
        prep_minutes: 20,
        rating: 4.8,
        review_count: 156,
        capacity_status: 'busy',
        image_url: '/src/assets/images/kitchen_hsr_bakery_1796207871430.jpg',
        is_featured: false,
        items: [
          {
            name: 'Malabar Cardamom & Pearl Sugar Knot',
            category: 'Morning Bake',
            description:
              'Laminated sourdough brioche braided with freshly pounded green cardamom and cultured butter.',
            price_inr: 190,
            allergens_json: ['Gluten', 'Dairy'],
            dietary_tags_json: ['Pure Veg'],
            is_signature: true,
            prep_minutes: 15,
          },
          {
            name: 'Roasted Pistachio & Dark Ganache Tart',
            category: 'Patisserie',
            description: '70% Idukki single-origin dark chocolate tart finished with Iranian pistachios.',
            price_inr: 280,
            allergens_json: ['Gluten', 'Dairy', 'Tree Nuts'],
            dietary_tags_json: ['Pure Veg'],
            is_signature: true,
            prep_minutes: 12,
          },
          {
            name: 'Avocado, Sesame & Chili Crisp Tartine',
            category: 'Savory Plates',
            description: 'Country sourdough toast topped with smashed avocado, toasted white sesame, and charred chili oil.',
            price_inr: 310,
            allergens_json: ['Gluten', 'Sesame'],
            dietary_tags_json: ['Vegan'],
            is_signature: false,
            prep_minutes: 14,
          },
          {
            name: 'Coorg Estate Cascara Cold Brew',
            category: 'Beverages',
            description: '18-hour slow-steeped washed Arabica over clear hand-cut ice.',
            price_inr: 175,
            allergens_json: [],
            dietary_tags_json: ['Vegan', 'Gluten Free', 'Dairy Free'],
            is_signature: false,
            prep_minutes: 5,
          },
        ],
      },
      {
        slug: 'sankey-heirloom-malleshwaram',
        name: 'Sankey Heirloom Pantry',
        locality: 'Malleshwaram',
        pin_code: '560003',
        cuisine: 'Old-Bengaluru Vegetarian Thali',
        description:
          'Zero-compromise pure vegetarian kitchen preserving grandmother recipes with clean allergen isolation zones.',
        prep_minutes: 22,
        rating: 4.9,
        review_count: 268,
        capacity_status: 'open',
        image_url: '/src/assets/images/kitchen_malleshwaram_thali_1796207871086.jpg',
        is_featured: true,
        items: [
          {
            name: 'Malleshwaram Grand Brass Thali',
            category: 'Curated Thalis',
            description:
              'Red matta rice, bisibele bath, two seasonal poriyals, kosambari, pepper rasam, curd, and crisp papad.',
            price_inr: 340,
            allergens_json: ['Dairy'],
            dietary_tags_json: ['Pure Veg', 'Gluten Free'],
            is_signature: true,
            prep_minutes: 22,
          },
          {
            name: 'Jain Satvik No-Onion-Garlic Meal Box',
            category: 'Curated Thalis',
            description:
              'Prepared on dedicated allergen-isolated cookware with moong dal kosambari, jeera rice, and bottle gourd kootu.',
            price_inr: 325,
            allergens_json: [],
            dietary_tags_json: ['Vegan', 'Jain Option', 'Gluten Free', 'Dairy Free'],
            is_signature: true,
            prep_minutes: 20,
          },
          {
            name: 'Crispy Peanut & Curry Leaf Chikki Bowl',
            category: 'Sweets',
            description: 'Organic Mandya jaggery brittle with roasted peanuts and dry ginger.',
            price_inr: 120,
            allergens_json: ['Peanuts'],
            dietary_tags_json: ['Vegan', 'Gluten Free'],
            is_signature: false,
            prep_minutes: 8,
          },
          {
            name: 'Spiced Kokum & Mint Buttermilk',
            category: 'Beverages',
            description: 'Chilled churned curd tempered with cumin, curry leaf, and grated ginger.',
            price_inr: 90,
            allergens_json: ['Dairy'],
            dietary_tags_json: ['Pure Veg', 'Gluten Free'],
            is_signature: false,
            prep_minutes: 5,
          },
        ],
      },
    ];

    const SUPABASE_DISH_IMAGES: Record<string, string> = {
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

    for (const k of seedKitchens) {
      const { items, ...kitchenRow } = k;
      const { data: insertedKitchen, error: kErr } = await this.client
        .from('kitchens')
        .insert(kitchenRow)
        .select('id')
        .single();
      if (kErr || !insertedKitchen) {
        throw new Error(`Failed to seed kitchen ${kitchenRow.name}: ${kErr?.message || 'unknown error'}`);
      }

      const { error: mErr } = await this.client
        .from('menu_items')
        .insert(
          items.map((item) => ({
            ...item,
            kitchen_id: insertedKitchen.id,
            image_url: SUPABASE_DISH_IMAGES[item.name] ?? kitchenRow.image_url,
          }))
        );
      if (mErr) {
        throw new Error(`Failed to seed menu items for ${kitchenRow.name}: ${mErr.message}`);
      }
    }

    const { error: acctErr } = await this.client.from('accounts').upsert([
      {
        full_name: 'Aarav Kulkarni',
        email: 'aarav.k@bengalurumail.in',
        phone: '+91 98450 22190',
        role: 'customer',
        status: 'active',
        assigned_kitchen_name: null,
      },
      {
        full_name: 'Meera Deshmukh',
        email: 'meera.d@indiranagarstudio.in',
        phone: '+91 98801 44218',
        role: 'customer',
        status: 'active',
        assigned_kitchen_name: null,
      },
      {
        full_name: 'Chef Farhan Qureshi',
        email: 'farhan@nizamclay.in',
        phone: '+91 99001 71204',
        role: 'kitchen_staff',
        status: 'active',
        assigned_kitchen_name: 'Nizam Clay & Saffron',
      },
      {
        full_name: 'Chef Raghavendra Rao',
        email: 'raghav@jayanagartiffin.in',
        phone: '+91 98455 31092',
        role: 'kitchen_staff',
        status: 'active',
        assigned_kitchen_name: 'Jayanagar Tiffin Atelier',
      },
      {
        full_name: 'Poojitha Adoni',
        email: 'admin@savorafdms.in',
        phone: '+91 80411 99001',
        role: 'admin',
        status: 'active',
        assigned_kitchen_name: null,
      },
    ], { onConflict: 'email' });
    if (acctErr) throw new Error(`Failed to seed accounts: ${acctErr.message}`);

    const { error: profErr } = await this.client.from('customer_profiles').upsert({
      customer_key: 'default',
      full_name: 'Aarav Kulkarni',
      phone: '+91 98450 22190',
      allergies_json: ['Peanuts'],
      strict_guardrail: true,
      dietary_preference: 'No preference',
    }, { onConflict: 'customer_key' });
    if (profErr) throw new Error(`Failed to seed default profile: ${profErr.message}`);

    const { error: addrErr } = await this.client.from('saved_addresses').insert([
      {
        customer_key: 'default',
        label: 'Home — Indiranagar',
        recipient_name: 'Aarav Kulkarni',
        street_line: '42, 12th Main Road, HAL 2nd Stage',
        locality: 'Indiranagar',
        pin_code: '560038',
        landmark: 'Near CMH Park',
        is_default: true,
      },
      {
        customer_key: 'default',
        label: 'Studio — Koramangala',
        recipient_name: 'Aarav Kulkarni',
        street_line: '18, 1st A Cross, 4th Block',
        locality: 'Koramangala',
        pin_code: '560034',
        landmark: 'Opposite Sony World Junction',
        is_default: false,
      },
    ]);
    if (addrErr) throw new Error(`Failed to seed saved addresses: ${addrErr.message}`);

    await this.syncLocalHistoryToSupabase();
    this.seeded = true;
  }

  async syncLocalHistoryToSupabase(): Promise<{ syncedOrders: number; syncedGroupOrders: number }> {
    const localOrders = listSqliteOrders();
    const localKeys = listSqliteOrderCustomerKeys();
    const localGroups = listSqliteGroupOrders();

    const [kitchensRes, menuRes, ordersRes, groupsRes] = await Promise.all([
      this.client.from('kitchens').select('id, name'),
      this.client.from('menu_items').select('id, kitchen_id, name'),
      this.client.from('orders').select('order_code'),
      this.client.from('group_orders').select('code'),
    ]);

    if (kitchensRes.error) throw new Error(`Supabase kitchens read failed: ${kitchensRes.error.message}`);
    if (menuRes.error) throw new Error(`Supabase menu_items read failed: ${menuRes.error.message}`);
    if (ordersRes.error) throw new Error(`Supabase orders read failed: ${ordersRes.error.message}`);
    if (groupsRes.error) throw new Error(`Supabase group_orders read failed: ${groupsRes.error.message}`);

    const kitchenIdByName = new Map<string, number>(
      (kitchensRes.data ?? []).map((k) => [String(k.name), Number(k.id)])
    );
    const menuIdByKitchenAndName = new Map<string, number>(
      (menuRes.data ?? []).map((m) => [`${Number(m.kitchen_id)}:${String(m.name)}`, Number(m.id)])
    );
    const existingOrderCodes = new Set((ordersRes.data ?? []).map((o) => String(o.order_code)));
    const existingGroupCodes = new Set((groupsRes.data ?? []).map((g) => String(g.code)));

    let syncedOrders = 0;
    for (const order of localOrders) {
      if (existingOrderCodes.has(order.orderCode)) continue;
      const supaKitchenId = kitchenIdByName.get(order.kitchenName);
      if (!supaKitchenId) continue;

      const { data: insertedOrder, error: oErr } = await this.client
        .from('orders')
        .insert({
          order_code: order.orderCode,
          customer_key: localKeys.get(order.id) ?? 'default',
          customer_name: order.customerName,
          customer_phone: order.customerPhone,
          kitchen_id: supaKitchenId,
          kitchen_name: order.kitchenName,
          locality: order.locality,
          delivery_address: order.deliveryAddress,
          pin_code: order.pinCode,
          status: order.status,
          delivery_pin: order.deliveryPin,
          estimated_minutes: order.estimatedMinutes,
          subtotal_inr: order.subtotalInr,
          delivery_fee_inr: order.deliveryFeeInr,
          discount_inr: order.discountInr,
          total_inr: order.totalInr,
          payment_method: order.paymentMethod,
          coupon_code: order.couponCode,
          eco_delivery: order.ecoDelivery,
          allergy_notes: order.allergyNotes,
          group_order_code: order.groupOrderCode,
          split_mode: order.splitMode,
          rating: order.rating,
          feedback_text: order.feedbackText,
          created_at: order.createdAt,
          updated_at: order.updatedAt,
        })
        .select('id')
        .single();

      if (oErr || !insertedOrder) {
        throw new Error(`Failed to sync order ${order.orderCode}: ${oErr?.message || 'insert returned empty'}`);
      }

      if (order.items.length > 0) {
        const { error: oiErr } = await this.client.from('order_items').insert(
          order.items.map((item) => ({
            order_id: insertedOrder.id,
            menu_item_id:
              menuIdByKitchenAndName.get(`${supaKitchenId}:${item.itemName}`) ?? item.menuItemId,
            item_name: item.itemName,
            unit_price_inr: item.unitPriceInr,
            quantity: item.quantity,
            participant_name: item.participantName,
            allergens_json: item.allergens,
          }))
        );
        if (oiErr) {
          throw new Error(`Failed to sync items for order ${order.orderCode}: ${oiErr.message}`);
        }
      }
      syncedOrders += 1;
    }

    let syncedGroupOrders = 0;
    for (const grp of localGroups) {
      if (existingGroupCodes.has(grp.code)) continue;
      const supaKitchenId = kitchenIdByName.get(grp.kitchenName);
      if (!supaKitchenId) continue;

      const { data: insertedGrp, error: gErr } = await this.client
        .from('group_orders')
        .insert({
          code: grp.code,
          title: grp.title,
          kitchen_id: supaKitchenId,
          host_name: grp.hostName,
          split_mode: grp.splitMode,
          status: grp.status,
          created_at: grp.createdAt,
        })
        .select('id')
        .single();

      if (gErr || !insertedGrp) {
        throw new Error(`Failed to sync group order ${grp.code}: ${gErr?.message || 'insert returned empty'}`);
      }

      const mappedGroupItems = grp.items
        .map((item) => {
          const supaMenuId = menuIdByKitchenAndName.get(`${supaKitchenId}:${item.itemName}`);
          if (!supaMenuId) return null;
          return {
            group_order_id: insertedGrp.id,
            participant_name: item.participantName,
            menu_item_id: supaMenuId,
            quantity: item.quantity,
            allergy_note: item.allergyNote,
          };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);

      if (mappedGroupItems.length > 0) {
        const { error: giErr } = await this.client.from('group_order_items').insert(mappedGroupItems);
        if (giErr) {
          throw new Error(`Failed to sync group order items for ${grp.code}: ${giErr.message}`);
        }
      }
      syncedGroupOrders += 1;
    }

    return { syncedOrders, syncedGroupOrders };
  }

  async getOrCreateProfile(customerKey: string): Promise<CustomerProfile> {
    await this.ensureSeeded();
    const { data } = await this.client
      .from('customer_profiles')
      .select('*')
      .eq('customer_key', customerKey)
      .maybeSingle();

    if (data) {
      return {
        customerKey: String(data.customer_key),
        fullName: String(data.full_name),
        phone: String(data.phone),
        allergies: parseArray(data.allergies_json),
        strictGuardrail: Boolean(data.strict_guardrail),
        dietaryPreference: String(data.dietary_preference),
        updatedAt: String(data.updated_at),
      };
    }

    const { data: created, error } = await this.client
      .from('customer_profiles')
      .insert({
        customer_key: customerKey,
        full_name: 'Bengaluru Guest',
        phone: '+91 98450 00000',
        allergies_json: [],
        strict_guardrail: true,
        dietary_preference: 'No preference',
      })
      .select('*')
      .single();

    if (error || !created) {
      throw new Error(error?.message || 'Failed to create customer profile.');
    }

    return {
      customerKey: String(created.customer_key),
      fullName: String(created.full_name),
      phone: String(created.phone),
      allergies: parseArray(created.allergies_json),
      strictGuardrail: Boolean(created.strict_guardrail),
      dietaryPreference: String(created.dietary_preference),
      updatedAt: String(created.updated_at),
    };
  }

  async updateProfile(
    customerKey: string,
    payload: {
      fullName: string;
      phone: string;
      allergies: string[];
      strictGuardrail: boolean;
      dietaryPreference: string;
    }
  ): Promise<CustomerProfile> {
    await this.getOrCreateProfile(customerKey);
    const { data, error } = await this.client
      .from('customer_profiles')
      .update({
        full_name: payload.fullName,
        phone: payload.phone,
        allergies_json: payload.allergies,
        strict_guardrail: payload.strictGuardrail,
        dietary_preference: payload.dietaryPreference,
        updated_at: new Date().toISOString(),
      })
      .eq('customer_key', customerKey)
      .select('*')
      .single();

    if (error || !data) throw new Error(error?.message || 'Profile update failed.');
    return {
      customerKey: String(data.customer_key),
      fullName: String(data.full_name),
      phone: String(data.phone),
      allergies: parseArray(data.allergies_json),
      strictGuardrail: Boolean(data.strict_guardrail),
      dietaryPreference: String(data.dietary_preference),
      updatedAt: String(data.updated_at),
    };
  }

  async listAddresses(customerKey: string): Promise<SavedAddress[]> {
    const { data, error } = await this.client
      .from('saved_addresses')
      .select('*')
      .eq('customer_key', customerKey)
      .order('is_default', { ascending: false })
      .order('id', { ascending: false });

    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => ({
      id: Number(row.id),
      label: String(row.label),
      recipientName: String(row.recipient_name),
      streetLine: String(row.street_line),
      locality: String(row.locality),
      pinCode: String(row.pin_code),
      landmark: String(row.landmark),
      isDefault: Boolean(row.is_default),
    }));
  }

  async createAddress(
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
  ): Promise<SavedAddress[]> {
    if (payload.isDefault) {
      const { error: resetErr } = await this.client
        .from('saved_addresses')
        .update({ is_default: false })
        .eq('customer_key', customerKey);
      if (resetErr) throw new Error(resetErr.message);
    }

    const { error } = await this.client.from('saved_addresses').insert({
      customer_key: customerKey,
      label: payload.label,
      recipient_name: payload.recipientName,
      street_line: payload.streetLine,
      locality: payload.locality,
      pin_code: payload.pinCode,
      landmark: payload.landmark,
      is_default: payload.isDefault,
    });
    if (error) throw new Error(error.message);
    return this.listAddresses(customerKey);
  }

  async setDefaultAddress(customerKey: string, addressId: number): Promise<SavedAddress[]> {
    const { error: clearErr } = await this.client
      .from('saved_addresses')
      .update({ is_default: false })
      .eq('customer_key', customerKey);
    if (clearErr) throw new Error(clearErr.message);

    const { error: setErr } = await this.client
      .from('saved_addresses')
      .update({ is_default: true })
      .eq('id', addressId)
      .eq('customer_key', customerKey);
    if (setErr) throw new Error(setErr.message);
    return this.listAddresses(customerKey);
  }

  async deleteAddress(customerKey: string, addressId: number): Promise<SavedAddress[]> {
    const { error } = await this.client
      .from('saved_addresses')
      .delete()
      .eq('id', addressId)
      .eq('customer_key', customerKey);
    if (error) throw new Error(error.message);
    return this.listAddresses(customerKey);
  }

  async toggleFavorite(customerKey: string, kitchenId: number): Promise<number[]> {
    const { data, error: fetchErr } = await this.client
      .from('favorites')
      .select('id')
      .eq('customer_key', customerKey)
      .eq('kitchen_id', kitchenId)
      .maybeSingle();
    if (fetchErr) throw new Error(fetchErr.message);

    if (data) {
      const { error: delErr } = await this.client.from('favorites').delete().eq('id', data.id);
      if (delErr) throw new Error(delErr.message);
    } else {
      const { error: insErr } = await this.client
        .from('favorites')
        .insert({ customer_key: customerKey, kitchen_id: kitchenId });
      if (insErr) throw new Error(insErr.message);
    }
    return this.listFavoriteKitchenIds(customerKey);
  }

  async listFavoriteKitchenIds(customerKey: string): Promise<number[]> {
    const { data, error } = await this.client
      .from('favorites')
      .select('kitchen_id')
      .eq('customer_key', customerKey);
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => Number(r.kitchen_id));
  }

  async listAccounts(): Promise<AccountRecord[]> {
    const { data, error } = await this.client
      .from('accounts')
      .select('id, full_name, email, phone, role, status, assigned_kitchen_name, created_at')
      .order('id', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => ({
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

  async getRoleHints(): Promise<RoleHint[]> {
    await this.ensureSeeded();
    const { data, error } = await this.client
      .from('accounts')
      .select('id, full_name, email, role, assigned_kitchen_name, password_hash')
      .eq('status', 'active')
      .order('id', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => ({
      id: Number(row.id),
      fullName: String(row.full_name),
      email: String(row.email),
      role: String(row.role) as AccountRole,
      assignedKitchenName: row.assigned_kitchen_name ? String(row.assigned_kitchen_name) : null,
      needsPasswordSetup: !row.password_hash,
    }));
  }

  async getAccountById(id: number): Promise<AuthUser | null> {
    const { data } = await this.client
      .from('accounts')
      .select('id, full_name, email, phone, role, status, assigned_kitchen_name')
      .eq('id', id)
      .maybeSingle();
    if (!data) return null;
    return {
      id: Number(data.id),
      fullName: String(data.full_name),
      email: String(data.email),
      phone: String(data.phone),
      role: String(data.role) as AccountRole,
      status: String(data.status) as AccountStatus,
      assignedKitchenName: data.assigned_kitchen_name ? String(data.assigned_kitchen_name) : null,
    };
  }

  async getAccountByEmailWithHash(
    email: string
  ): Promise<(AuthUser & { passwordHash: string | null }) | null> {
    await this.ensureSeeded();
    const { data } = await this.client
      .from('accounts')
      .select('id, full_name, email, phone, role, status, assigned_kitchen_name, password_hash')
      .ilike('email', email.trim())
      .maybeSingle();
    if (!data) return null;
    return {
      id: Number(data.id),
      fullName: String(data.full_name),
      email: String(data.email),
      phone: String(data.phone),
      role: String(data.role) as AccountRole,
      status: String(data.status) as AccountStatus,
      assignedKitchenName: data.assigned_kitchen_name ? String(data.assigned_kitchen_name) : null,
      passwordHash: data.password_hash ? String(data.password_hash) : null,
    };
  }

  async setAccountPasswordHash(accountId: number, passwordHash: string): Promise<AuthUser | null> {
    const { data, error } = await this.client
      .from('accounts')
      .update({ password_hash: passwordHash })
      .eq('id', accountId)
      .is('password_hash', null)
      .select('id')
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    return this.getAccountById(accountId);
  }

  async registerAccount(input: {
    fullName: string;
    email: string;
    phone: string;
    role: 'customer' | 'kitchen_staff';
    assignedKitchenName: string | null;
    passwordHash: string;
  }): Promise<{ ok: true; user: AuthUser } | { ok: false; status: number; error: string }> {
    const existing = await this.getAccountByEmailWithHash(input.email);
    if (existing) {
      return { ok: false, status: 409, error: 'An account with this email already exists.' };
    }
    const { data, error } = await this.client
      .from('accounts')
      .insert({
        full_name: input.fullName,
        email: input.email.trim().toLowerCase(),
        phone: input.phone,
        role: input.role,
        status: 'active',
        assigned_kitchen_name: input.role === 'kitchen_staff' ? input.assignedKitchenName : null,
        password_hash: input.passwordHash,
      })
      .select('id, full_name, email, phone, role, status, assigned_kitchen_name')
      .single();
    if (error || !data) {
      throw new Error(error?.message || 'Account registration failed.');
    }
    return {
      ok: true,
      user: {
        id: Number(data.id),
        fullName: String(data.full_name),
        email: String(data.email),
        phone: String(data.phone),
        role: String(data.role) as AccountRole,
        status: String(data.status) as AccountStatus,
        assignedKitchenName: data.assigned_kitchen_name ? String(data.assigned_kitchen_name) : null,
      },
    };
  }

  async updateAccount(
    accountId: number,
    payload: { role: AccountRole; status: AccountStatus; assignedKitchenName: string | null }
  ): Promise<AccountRecord | null> {
    const { data, error } = await this.client
      .from('accounts')
      .update({
        role: payload.role,
        status: payload.status,
        assigned_kitchen_name: payload.assignedKitchenName,
      })
      .eq('id', accountId)
      .select('id, full_name, email, phone, role, status, assigned_kitchen_name, created_at')
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    return {
      id: Number(data.id),
      fullName: String(data.full_name),
      email: String(data.email),
      phone: String(data.phone),
      role: String(data.role) as AccountRole,
      status: String(data.status) as AccountStatus,
      assignedKitchenName: data.assigned_kitchen_name ? String(data.assigned_kitchen_name) : null,
      createdAt: String(data.created_at),
    };
  }

  async getOrderMeta(orderId: number): Promise<{ kitchenName: string; customerKey: string } | null> {
    const { data } = await this.client
      .from('orders')
      .select('kitchen_name, customer_key')
      .eq('id', orderId)
      .maybeSingle();
    if (!data) return null;
    return { kitchenName: String(data.kitchen_name), customerKey: String(data.customer_key) };
  }

  async getKitchenNameById(kitchenId: number): Promise<string | null> {
    const { data } = await this.client
      .from('kitchens')
      .select('name')
      .eq('id', kitchenId)
      .maybeSingle();
    return data ? String(data.name) : null;
  }

  async getMenuItemKitchenName(itemId: number): Promise<string | null> {
    const { data } = await this.client
      .from('menu_items')
      .select('kitchens(name)')
      .eq('id', itemId)
      .maybeSingle();
    if (!data || !data.kitchens) return null;
    const rel = data.kitchens as { name?: unknown } | { name?: unknown }[];
    if (Array.isArray(rel)) {
      return rel[0]?.name ? String(rel[0].name) : null;
    }
    return rel.name ? String(rel.name) : null;
  }

  async listKitchens(): Promise<Kitchen[]> {
    const { data: kitchenRows, error: kErr } = await this.client
      .from('kitchens')
      .select('*')
      .order('is_featured', { ascending: false })
      .order('rating', { ascending: false })
      .order('id', { ascending: true });
    if (kErr) throw new Error(kErr.message);

    const { data: menuRows, error: mErr } = await this.client
      .from('menu_items')
      .select('*')
      .order('is_signature', { ascending: false })
      .order('id', { ascending: true });
    if (mErr) throw new Error(mErr.message);

    const menuByKitchen = new Map<number, MenuItem[]>();
    const kitchenImageMap = new Map<number, string>(
      (kitchenRows ?? []).map((kr) => [Number(kr.id), String(kr.image_url || '')])
    );
    for (const row of menuRows ?? []) {
      const kId = Number(row.kitchen_id);
      const item: MenuItem = {
        id: Number(row.id),
        kitchenId: kId,
        name: String(row.name),
        category: String(row.category),
        description: String(row.description),
        priceInr: Number(row.price_inr),
        allergens: parseArray(row.allergens_json),
        dietaryTags: parseArray(row.dietary_tags_json),
        isAvailable: Boolean(row.is_available),
        isSignature: Boolean(row.is_signature),
        prepMinutes: Number(row.prep_minutes),
        imageUrl:
          String(row.image_url || '') ||
          kitchenImageMap.get(kId) ||
          '/src/assets/images/hero_bengaluru_feast_1796207867965.jpg',
      };
      const list = menuByKitchen.get(item.kitchenId) ?? [];
      list.push(item);
      menuByKitchen.set(item.kitchenId, list);
    }

    return (kitchenRows ?? []).map((row) => ({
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
      isFeatured: Boolean(row.is_featured),
      menuItems: menuByKitchen.get(Number(row.id)) ?? [],
    }));
  }

  async listOrders(): Promise<OrderRecord[]> {
    const { data: orderRows, error: oErr } = await this.client
      .from('orders')
      .select('*')
      .order('id', { ascending: false });
    if (oErr) throw new Error(oErr.message);

    const { data: itemRows, error: iErr } = await this.client
      .from('order_items')
      .select('*')
      .order('id', { ascending: true });
    if (iErr) throw new Error(iErr.message);

    const itemsByOrder = new Map<number, OrderItem[]>();
    for (const r of itemRows ?? []) {
      const orderId = Number(r.order_id);
      const list = itemsByOrder.get(orderId) ?? [];
      list.push({
        id: Number(r.id),
        menuItemId: Number(r.menu_item_id),
        itemName: String(r.item_name),
        unitPriceInr: Number(r.unit_price_inr),
        quantity: Number(r.quantity),
        participantName: r.participant_name ? String(r.participant_name) : null,
        allergens: parseArray(r.allergens_json),
      });
      itemsByOrder.set(orderId, list);
    }

    return (orderRows ?? []).map((row) => ({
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
      ecoDelivery: Boolean(row.eco_delivery ?? true),
      allergyNotes: String(row.allergy_notes ?? ''),
      groupOrderCode: row.group_order_code ? String(row.group_order_code) : null,
      splitMode: row.split_mode ? (String(row.split_mode) as SplitMode) : null,
      rating: row.rating !== null ? Number(row.rating) : null,
      feedbackText: row.feedback_text ? String(row.feedback_text) : null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      items: itemsByOrder.get(Number(row.id)) ?? [],
    }));
  }

  async listGroupOrders(): Promise<GroupOrder[]> {
    const { data: grpRows, error: gErr } = await this.client
      .from('group_orders')
      .select('*, kitchens(name)')
      .order('id', { ascending: false });
    if (gErr) throw new Error(gErr.message);

    const { data: itemRows, error: iErr } = await this.client
      .from('group_order_items')
      .select('*, menu_items(name, price_inr, allergens_json)')
      .order('id', { ascending: true });
    if (iErr) throw new Error(iErr.message);

    const itemsByGrp = new Map<number, GroupOrderItem[]>();
    for (const r of itemRows ?? []) {
      const grpId = Number(r.group_order_id);
      const menu = (r.menu_items ?? {}) as Record<string, unknown>;
      const list = itemsByGrp.get(grpId) ?? [];
      list.push({
        id: Number(r.id),
        participantName: String(r.participant_name),
        menuItemId: Number(r.menu_item_id),
        itemName: String(menu.name ?? ''),
        unitPriceInr: Number(menu.price_inr ?? 0),
        quantity: Number(r.quantity),
        allergens: parseArray(menu.allergens_json),
        allergyNote: String(r.allergy_note ?? ''),
      });
      itemsByGrp.set(grpId, list);
    }

    return (grpRows ?? []).map((row) => {
      const k = (row.kitchens ?? {}) as Record<string, unknown>;
      return {
        id: Number(row.id),
        code: String(row.code),
        title: String(row.title),
        kitchenId: Number(row.kitchen_id),
        kitchenName: String(k.name ?? ''),
        hostName: String(row.host_name),
        splitMode: String(row.split_mode) as SplitMode,
        status: String(row.status) as 'open' | 'locked' | 'ordered',
        createdAt: String(row.created_at),
        items: itemsByGrp.get(Number(row.id)) ?? [],
      };
    });
  }

  async placeOrder(input: {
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
  }): Promise<{ ok: true; order: OrderRecord } | { ok: false; status: number; error: string }> {
    const { data: kitchen } = await this.client
      .from('kitchens')
      .select('*')
      .eq('id', input.kitchenId)
      .maybeSingle();

    if (!kitchen) return { ok: false, status: 404, error: 'Selected kitchen not found.' };
    if (String(kitchen.capacity_status) === 'paused') {
      return { ok: false, status: 400, error: 'This kitchen has paused incoming orders right now.' };
    }

    const profile = await this.getOrCreateProfile(input.customerKey);
    const userAllergies = new Set(profile.allergies.map((a) => a.toLowerCase()));

    const { data: dbMenu } = await this.client
      .from('menu_items')
      .select('*')
      .eq('kitchen_id', input.kitchenId);
    const menuMap = new Map<number, Record<string, unknown>>();
    for (const row of dbMenu ?? []) {
      menuMap.set(Number(row.id), row);
    }

    const resolvedItems: {
      menu_item_id: number;
      item_name: string;
      unit_price_inr: number;
      quantity: number;
      participant_name: string | null;
      allergens_json: string[];
    }[] = [];
    const allergenConflicts: string[] = [];

    for (const reqItem of input.items) {
      const dbItem = menuMap.get(reqItem.menuItemId);
      if (!dbItem) {
        return {
          ok: false,
          status: 400,
          error: 'One or more dishes do not belong to the selected kitchen.',
        };
      }
      if (!dbItem.is_available) {
        return { ok: false, status: 400, error: `"${String(dbItem.name)}" is currently sold out.` };
      }

      const allergens = parseArray(dbItem.allergens_json);
      const matching = allergens.filter((a) => userAllergies.has(a.toLowerCase()));
      if (matching.length > 0) {
        allergenConflicts.push(`${String(dbItem.name)} (${matching.join(', ')})`);
      }

      resolvedItems.push({
        menu_item_id: Number(dbItem.id),
        item_name: String(dbItem.name),
        unit_price_inr: Number(dbItem.price_inr),
        quantity: reqItem.quantity,
        participant_name: reqItem.participantName ?? null,
        allergens_json: allergens,
      });
    }

    if (profile.strictGuardrail && allergenConflicts.length > 0 && !input.acknowledgeAllergenWarning) {
      return {
        ok: false,
        status: 400,
        error: `Allergy Guardrail blocked checkout: ${allergenConflicts.join('; ')}. Confirm acknowledgment or adjust your bag.`,
      };
    }

    const subtotalInr = resolvedItems.reduce((sum, i) => sum + i.unit_price_inr * i.quantity, 0);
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

    const { data: createdOrder, error: oErr } = await this.client
      .from('orders')
      .insert({
        order_code: orderCode,
        customer_key: input.customerKey,
        customer_name: input.customerName,
        customer_phone: input.customerPhone,
        kitchen_id: input.kitchenId,
        kitchen_name: String(kitchen.name),
        locality: String(kitchen.locality),
        delivery_address: input.deliveryAddress,
        pin_code: input.pinCode,
        status: 'placed',
        delivery_pin: deliveryPin,
        estimated_minutes: prepMinutes,
        subtotal_inr: subtotalInr,
        delivery_fee_inr: deliveryFeeInr,
        discount_inr: couponResult.discountInr,
        total_inr: totalInr,
        payment_method: paymentMethod,
        coupon_code: couponResult.normalizedCode,
        eco_delivery: ecoDelivery,
        allergy_notes: input.allergyNotes,
        group_order_code: input.groupOrderCode ?? null,
        split_mode: input.splitMode ?? null,
      })
      .select('id')
      .single();

    if (oErr || !createdOrder) {
      throw new Error(oErr?.message || 'Failed to insert order.');
    }

    const { error: oiErr } = await this.client
      .from('order_items')
      .insert(resolvedItems.map((i) => ({ ...i, order_id: createdOrder.id })));
    if (oiErr) {
      await this.client.from('orders').delete().eq('id', createdOrder.id);
      throw new Error(`Failed to insert order items: ${oiErr.message}`);
    }

    if (input.groupOrderCode) {
      const { error: grpErr } = await this.client
        .from('group_orders')
        .update({ status: 'ordered' })
        .eq('code', input.groupOrderCode);
      if (grpErr) throw new Error(`Failed to finalize group order: ${grpErr.message}`);
    }

    const orders = await this.listOrders();
    const order = orders.find((o) => o.id === Number(createdOrder.id));
    if (!order) {
      throw new Error('Order was written but could not be read back from Supabase.');
    }
    return { ok: true, order };
  }

  async updateOrderStatus(orderId: number, status: OrderStatus): Promise<OrderRecord | null> {
    const etaMap: Record<OrderStatus, number> = {
      placed: 32,
      accepted: 25,
      preparing: 18,
      out_for_delivery: 9,
      delivered: 0,
      cancelled: 0,
    };

    const { data, error } = await this.client
      .from('orders')
      .update({
        status,
        estimated_minutes: etaMap[status],
        updated_at: new Date().toISOString(),
      })
      .eq('id', orderId)
      .select('id')
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!data) return null;
    const orders = await this.listOrders();
    return orders.find((o) => o.id === orderId) ?? null;
  }

  async cancelOrder(
    orderId: number
  ): Promise<{ ok: true; order: OrderRecord } | { ok: false; status: number; error: string }> {
    const { data: existing, error: fetchErr } = await this.client
      .from('orders')
      .select('id, status')
      .eq('id', orderId)
      .maybeSingle();

    if (fetchErr) throw new Error(fetchErr.message);
    if (!existing) return { ok: false, status: 404, error: 'Order not found.' };
    if (existing.status !== 'placed' && existing.status !== 'accepted') {
      return {
        ok: false,
        status: 400,
        error: 'Cancellation policy: this order is already in preparation or dispatched and cannot be cancelled.',
      };
    }

    const { error: updErr } = await this.client
      .from('orders')
      .update({ status: 'cancelled', estimated_minutes: 0, updated_at: new Date().toISOString() })
      .eq('id', orderId);
    if (updErr) throw new Error(updErr.message);

    const orders = await this.listOrders();
    const updated = orders.find((o) => o.id === orderId);
    if (!updated) throw new Error('Order cancelled but failed to read back from Supabase.');
    return { ok: true, order: updated };
  }

  async submitOrderFeedback(
    orderId: number,
    rating: number,
    feedbackText: string
  ): Promise<OrderRecord | null> {
    const { data: order, error: fetchErr } = await this.client
      .from('orders')
      .select('id, kitchen_id')
      .eq('id', orderId)
      .maybeSingle();

    if (fetchErr) throw new Error(fetchErr.message);
    if (!order) return null;

    const { error: fbErr } = await this.client
      .from('orders')
      .update({
        rating,
        feedback_text: feedbackText,
        updated_at: new Date().toISOString(),
      })
      .eq('id', orderId);
    if (fbErr) throw new Error(fbErr.message);

    const { data: kitchen } = await this.client
      .from('kitchens')
      .select('rating, review_count')
      .eq('id', order.kitchen_id)
      .maybeSingle();

    if (kitchen) {
      const nextCount = Number(kitchen.review_count) + 1;
      const nextRating = Number(
        ((Number(kitchen.rating) * Number(kitchen.review_count) + rating) / nextCount).toFixed(2)
      );
      const { error: kUpdErr } = await this.client
        .from('kitchens')
        .update({ rating: nextRating, review_count: nextCount })
        .eq('id', order.kitchen_id);
      if (kUpdErr) throw new Error(kUpdErr.message);
    }

    const orders = await this.listOrders();
    return orders.find((o) => o.id === orderId) ?? null;
  }

  async createGroupOrder(input: {
    title: string;
    kitchenId: number;
    hostName: string;
    splitMode: SplitMode;
  }): Promise<GroupOrder | null> {
    const code = `SAV-BLR-${Math.floor(100 + Math.random() * 899)}`;
    const { data, error } = await this.client
      .from('group_orders')
      .insert({
        code,
        title: input.title,
        kitchen_id: input.kitchenId,
        host_name: input.hostName,
        split_mode: input.splitMode,
        status: 'open',
      })
      .select('id')
      .single();

    if (error) throw new Error(error.message);
    if (!data) return null;
    const all = await this.listGroupOrders();
    return all.find((g) => g.id === Number(data.id)) ?? null;
  }

  async addGroupOrderItem(
    code: string,
    input: { participantName: string; menuItemId: number; quantity: number; allergyNote: string }
  ): Promise<{ ok: true; groupOrder: GroupOrder } | { ok: false; status: number; error: string }> {
    const { data: grp, error: grpErr } = await this.client
      .from('group_orders')
      .select('*')
      .eq('code', code)
      .maybeSingle();

    if (grpErr) throw new Error(grpErr.message);
    if (!grp) return { ok: false, status: 404, error: 'Group order session not found.' };
    if (grp.status !== 'open') return { ok: false, status: 400, error: 'This group order is already finalized.' };

    const { data: menuItem, error: mErr } = await this.client
      .from('menu_items')
      .select('*')
      .eq('id', input.menuItemId)
      .eq('kitchen_id', grp.kitchen_id)
      .maybeSingle();

    if (mErr) throw new Error(mErr.message);
    if (!menuItem) return { ok: false, status: 400, error: 'Dish does not belong to this group order kitchen.' };
    if (!menuItem.is_available) return { ok: false, status: 400, error: 'This dish is currently unavailable.' };

    const { error: insErr } = await this.client.from('group_order_items').insert({
      group_order_id: grp.id,
      participant_name: input.participantName,
      menu_item_id: input.menuItemId,
      quantity: input.quantity,
      allergy_note: input.allergyNote,
    });
    if (insErr) throw new Error(insErr.message);

    const all = await this.listGroupOrders();
    const updated = all.find((g) => g.code === code);
    if (!updated) throw new Error('Group item saved but failed to reload group order.');
    return { ok: true, groupOrder: updated };
  }

  async removeGroupOrderItem(code: string, itemId: number): Promise<GroupOrder | null> {
    const { data: grp, error: grpErr } = await this.client
      .from('group_orders')
      .select('id, status')
      .eq('code', code)
      .maybeSingle();
    if (grpErr) throw new Error(grpErr.message);
    if (!grp || grp.status !== 'open') return null;

    const { error: delErr } = await this.client
      .from('group_order_items')
      .delete()
      .eq('id', itemId)
      .eq('group_order_id', grp.id);
    if (delErr) throw new Error(delErr.message);

    const all = await this.listGroupOrders();
    return all.find((g) => g.code === code) ?? null;
  }

  async updateGroupOrderSplitMode(code: string, splitMode: SplitMode): Promise<GroupOrder | null> {
    const { data, error } = await this.client
      .from('group_orders')
      .update({ split_mode: splitMode })
      .eq('code', code)
      .select('id')
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;

    const all = await this.listGroupOrders();
    return all.find((g) => g.code === code) ?? null;
  }

  async updateKitchenCapacity(kitchenId: number, capacityStatus: CapacityStatus): Promise<Kitchen | null> {
    const { data, error } = await this.client
      .from('kitchens')
      .update({ capacity_status: capacityStatus })
      .eq('id', kitchenId)
      .select('id')
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;

    const all = await this.listKitchens();
    return all.find((k) => k.id === kitchenId) ?? null;
  }

  async updateKitchen(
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
  ): Promise<Kitchen | null> {
    const { data, error } = await this.client
      .from('kitchens')
      .update({
        name: input.name,
        locality: input.locality,
        pin_code: input.pinCode,
        cuisine: input.cuisine,
        description: input.description,
        prep_minutes: input.prepMinutes,
        capacity_status: input.capacityStatus,
      })
      .eq('id', kitchenId)
      .select('id')
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;

    const all = await this.listKitchens();
    return all.find((k) => k.id === kitchenId) ?? null;
  }

  async addMenuItem(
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
  ): Promise<MenuItem | null> {
    const img =
      (input.imageUrl && input.imageUrl.trim()) ||
      '/src/assets/images/hero_bengaluru_feast_1796207867965.jpg';

    const { data, error } = await this.client
      .from('menu_items')
      .insert({
        kitchen_id: kitchenId,
        name: input.name,
        category: input.category,
        description: input.description,
        price_inr: input.priceInr,
        allergens_json: input.allergens,
        dietary_tags_json: input.dietaryTags,
        is_available: true,
        is_signature: false,
        prep_minutes: input.prepMinutes,
        image_url: img,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    if (!data) return null;
    return {
      id: Number(data.id),
      kitchenId: Number(data.kitchen_id),
      name: String(data.name),
      category: String(data.category),
      description: String(data.description),
      priceInr: Number(data.price_inr),
      allergens: parseArray(data.allergens_json),
      dietaryTags: parseArray(data.dietary_tags_json),
      isAvailable: Boolean(data.is_available),
      isSignature: Boolean(data.is_signature),
      prepMinutes: Number(data.prep_minutes),
      imageUrl: String(data.image_url || img),
    };
  }

  async updateMenuItem(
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
  ): Promise<MenuItem | null> {
    const updatePayload: Record<string, unknown> = {
      name: input.name,
      category: input.category,
      description: input.description,
      price_inr: input.priceInr,
      allergens_json: input.allergens,
      prep_minutes: input.prepMinutes,
      is_available: input.isAvailable,
    };
    if (input.imageUrl && input.imageUrl.trim()) {
      updatePayload.image_url = input.imageUrl.trim();
    }

    const { data, error } = await this.client
      .from('menu_items')
      .update(updatePayload)
      .eq('id', itemId)
      .select('*')
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!data) return null;
    return {
      id: Number(data.id),
      kitchenId: Number(data.kitchen_id),
      name: String(data.name),
      category: String(data.category),
      description: String(data.description),
      priceInr: Number(data.price_inr),
      allergens: parseArray(data.allergens_json),
      dietaryTags: parseArray(data.dietary_tags_json),
      isAvailable: Boolean(data.is_available),
      isSignature: Boolean(data.is_signature),
      prepMinutes: Number(data.prep_minutes),
      imageUrl:
        String(data.image_url || '') ||
        '/src/assets/images/hero_bengaluru_feast_1796207867965.jpg',
    };
  }

  async deleteMenuItem(itemId: number): Promise<boolean> {
    const { error } = await this.client.from('menu_items').delete().eq('id', itemId);
    if (error) throw new Error(error.message);
    return true;
  }

  async toggleMenuItemAvailability(itemId: number, isAvailable: boolean): Promise<MenuItem | null> {
    const { data, error } = await this.client
      .from('menu_items')
      .update({ is_available: isAvailable })
      .eq('id', itemId)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    return {
      id: Number(data.id),
      kitchenId: Number(data.kitchen_id),
      name: String(data.name),
      category: String(data.category),
      description: String(data.description),
      priceInr: Number(data.price_inr),
      allergens: parseArray(data.allergens_json),
      dietaryTags: parseArray(data.dietary_tags_json),
      isAvailable: Boolean(data.is_available),
      isSignature: Boolean(data.is_signature),
      prepMinutes: Number(data.prep_minutes),
      imageUrl:
        String(data.image_url || '') ||
        '/src/assets/images/hero_bengaluru_feast_1796207867965.jpg',
    };
  }

  async onboardKitchen(input: {
    name: string;
    locality: string;
    pinCode: string;
    cuisine: string;
    description: string;
    prepMinutes: number;
  }): Promise<Kitchen> {
    const slugBase = input.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const slug = `${slugBase}-${Math.floor(100 + Math.random() * 899)}`;

    const { data, error } = await this.client
      .from('kitchens')
      .insert({
        slug,
        name: input.name,
        locality: input.locality,
        pin_code: input.pinCode,
        cuisine: input.cuisine,
        description: input.description,
        prep_minutes: input.prepMinutes,
        rating: 4.7,
        review_count: 1,
        capacity_status: 'open',
        image_url: '/src/assets/images/kitchen_malleshwaram_thali_1796207871086.jpg',
        is_featured: false,
      })
      .select('id')
      .single();

    if (error || !data) throw new Error(error?.message || 'Failed to onboard kitchen.');
    const all = await this.listKitchens();
    return all.find((k) => k.id === Number(data.id))!;
  }

  async getBootstrapData(
    customerKey: string,
    currentUser: AuthUser | null = null
  ): Promise<BootstrapPayload> {
    await this.ensureSeeded();
    const [kitchens, profile, addresses, favoriteKitchenIds, allOrders, groupOrders, allAccounts, orderKeyRows] =
      await Promise.all([
        this.listKitchens(),
        this.getOrCreateProfile(customerKey),
        this.listAddresses(customerKey),
        this.listFavoriteKitchenIds(customerKey),
        this.listOrders(),
        this.listGroupOrders(),
        currentUser?.role === 'admin' ? this.listAccounts() : Promise.resolve([]),
        this.client.from('orders').select('id, customer_key'),
      ]);

    const keyMap = new Map<number, string>(
      ((orderKeyRows.data ?? []) as { id: number; customer_key: string }[]).map((r) => [
        Number(r.id),
        String(r.customer_key),
      ])
    );

    let orders: OrderRecord[] = [];
    if (currentUser?.role === 'admin') {
      orders = allOrders;
    } else if (currentUser?.role === 'kitchen_staff') {
      orders = currentUser.assignedKitchenName
        ? allOrders.filter((o) => o.kitchenName === currentUser.assignedKitchenName)
        : allOrders;
    } else if (currentUser?.role === 'customer') {
      orders = allOrders.filter((o) => keyMap.get(o.id) === customerKey);
    }

    const nonCancelled = orders.filter((o) => o.status !== 'cancelled');
    const activeOrders = orders.filter((o) => o.status !== 'delivered' && o.status !== 'cancelled').length;
    const grossRevenueInr = nonCancelled.reduce((sum, o) => sum + o.totalInr, 0);
    const ecoOrdersCount = nonCancelled.filter((o) => o.ecoDelivery).length;
    const allergyFlaggedCount = nonCancelled.filter((o) => o.allergyNotes.trim().length > 0).length;

    const visibleKitchens =
      currentUser?.role === 'admin'
        ? kitchens
        : currentUser?.role === 'kitchen_staff'
        ? kitchens.filter((k) => !currentUser.assignedKitchenName || k.name === currentUser.assignedKitchenName)
        : [];

    const kitchenMetrics: KitchenMetric[] = visibleKitchens.map((k) => {
      const kOrders = nonCancelled.filter((o) => o.kitchenId === k.id);
      return {
        kitchenId: k.id,
        kitchenName: k.name,
        locality: k.locality,
        orderCount: kOrders.length,
        grossRevenueInr: kOrders.reduce((s, o) => s + o.totalInr, 0),
        rating: k.rating,
        capacityStatus: k.capacityStatus,
      };
    });

    return {
      currentUser,
      storageDriver: 'supabase',
      kitchens,
      profile,
      addresses,
      favoriteKitchenIds,
      orders,
      groupOrders,
      accounts: allAccounts,
      metrics: {
        totalOrders: nonCancelled.length,
        activeOrders,
        grossRevenueInr,
        ecoOrdersCount,
        allergyFlaggedCount,
        kitchenMetrics,
      },
    };
  }
}
