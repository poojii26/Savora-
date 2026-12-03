import 'dotenv/config';
import * as sqliteDb from './db.ts';
import {
  createSupabaseClientIfConfigured,
  detectSupabaseKeyRole,
  getSupabaseEnvDiagnostics,
  SupabaseStore,
} from './supabase-store.ts';
import type {
  AccountRecord,
  AccountRole,
  AccountStatus,
  AuthUser,
  BootstrapPayload,
  CapacityStatus,
  CustomerProfile,
  GroupOrder,
  Kitchen,
  MenuItem,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  RoleHint,
  SavedAddress,
  SplitMode,
} from '../src/types.ts';

let supabaseStore: SupabaseStore | null = null;
let lastSupabaseError: string | null = null;
const supabaseClient = createSupabaseClientIfConfigured();
if (supabaseClient) {
  supabaseStore = new SupabaseStore(supabaseClient);
  console.log(`Savora backend configured to use Supabase (key role: ${detectSupabaseKeyRole()}).`);
} else {
  console.log('Savora backend running with local SQLite persistence (data/savora.db).');
}

async function readWithStore<T>(
  supaFn: (s: SupabaseStore) => Promise<T>,
  sqliteFn: () => T
): Promise<T> {
  if (!supabaseStore) {
    return sqliteFn();
  }
  try {
    const result = await supaFn(supabaseStore);
    lastSupabaseError = null;
    return result;
  } catch (err) {
    lastSupabaseError = err instanceof Error ? err.message : 'Supabase operation failed.';
    console.warn('Supabase read/seed failed, falling back to local SQLite:', err);
    return sqliteFn();
  }
}

async function writeWithStore<T>(
  supaFn: (s: SupabaseStore) => Promise<T>,
  sqliteFn: () => T
): Promise<T> {
  if (!supabaseStore) {
    return sqliteFn();
  }
  try {
    await supabaseStore.ensureSeeded();
    const result = await supaFn(supabaseStore);
    lastSupabaseError = null;
    return result;
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Supabase write failed.';
    const keyRole = detectSupabaseKeyRole();
    const hint =
      keyRole === 'anon'
        ? ' (Detected anon/publishable key — use SUPABASE_SERVICE_ROLE_KEY or disable RLS on Savora tables.)'
        : '';
    lastSupabaseError = `${rawMsg}${hint}`;
    console.error('Supabase write failed (no SQLite fallback to prevent data split):', lastSupabaseError);
    throw new Error(lastSupabaseError);
  }
}

export const store = {
  getSupabaseStatus: (): {
    configured: boolean;
    connected: boolean;
    keyRole: 'service_role' | 'anon' | 'unknown' | 'unconfigured';
    envStatus: { hasUrl: boolean; hasValidUrl: boolean; hasKey: boolean };
    lastError: string | null;
  } => ({
    configured: Boolean(supabaseStore),
    connected: Boolean(supabaseStore) && lastSupabaseError === null,
    keyRole: detectSupabaseKeyRole(),
    envStatus: getSupabaseEnvDiagnostics(),
    lastError: lastSupabaseError,
  }),

  getHealthDiagnostics: async (): Promise<{
    ok: boolean;
    storageDriver: 'supabase' | 'sqlite';
    supabaseStatus: {
      configured: boolean;
      connected: boolean;
      keyRole: 'service_role' | 'anon' | 'unknown' | 'unconfigured';
      envStatus: { hasUrl: boolean; hasValidUrl: boolean; hasKey: boolean };
      lastError: string | null;
    };
    counts: Record<string, number> | null;
  }> => {
    if (!supabaseStore) {
      return {
        ok: true,
        storageDriver: 'sqlite',
        supabaseStatus: store.getSupabaseStatus(),
        counts: null,
      };
    }
    try {
      const diag = await supabaseStore.getDiagnostics();
      lastSupabaseError = null;
      return {
        ok: true,
        storageDriver: 'supabase',
        supabaseStatus: {
          configured: true,
          connected: true,
          keyRole: diag.keyRole,
          envStatus: getSupabaseEnvDiagnostics(),
          lastError: null,
        },
        counts: diag.counts,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Supabase diagnostics failed.';
      lastSupabaseError = msg;
      return {
        ok: true,
        storageDriver: 'sqlite',
        supabaseStatus: store.getSupabaseStatus(),
        counts: null,
      };
    }
  },

  syncLocalHistoryToSupabase: async (): Promise<{
    ok: boolean;
    syncedOrders: number;
    syncedGroupOrders: number;
    error?: string;
  }> => {
    if (!supabaseStore) {
      return {
        ok: false,
        syncedOrders: 0,
        syncedGroupOrders: 0,
        error: 'Supabase environment variables (SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY) are not configured.',
      };
    }
    try {
      await supabaseStore.ensureSeeded();
      const res = await supabaseStore.syncLocalHistoryToSupabase();
      lastSupabaseError = null;
      return { ok: true, ...res };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to sync history to Supabase.';
      lastSupabaseError = msg;
      return { ok: false, syncedOrders: 0, syncedGroupOrders: 0, error: msg };
    }
  },

  getBootstrapData: (customerKey: string, currentUser: AuthUser | null = null): Promise<BootstrapPayload> =>
    readWithStore(
      (s) => s.getBootstrapData(customerKey, currentUser),
      () => sqliteDb.getBootstrapData(customerKey, currentUser)
    ),

  getRoleHints: (): Promise<RoleHint[]> =>
    readWithStore(
      (s) => s.getRoleHints(),
      () => sqliteDb.getRoleHints()
    ),

  getAccountById: (id: number): Promise<AuthUser | null> =>
    readWithStore(
      (s) => s.getAccountById(id),
      () => sqliteDb.getAccountById(id)
    ),

  getAccountByEmailWithHash: (
    email: string
  ): Promise<(AuthUser & { passwordHash: string | null }) | null> =>
    readWithStore(
      (s) => s.getAccountByEmailWithHash(email),
      () => sqliteDb.getAccountByEmailWithHash(email)
    ),

  setAccountPasswordHash: (accountId: number, passwordHash: string): Promise<AuthUser | null> =>
    writeWithStore(
      (s) => s.setAccountPasswordHash(accountId, passwordHash),
      () => sqliteDb.setAccountPasswordHash(accountId, passwordHash)
    ),

  registerAccount: (input: {
    fullName: string;
    email: string;
    phone: string;
    role: 'customer' | 'kitchen_staff';
    assignedKitchenName: string | null;
    passwordHash: string;
  }): Promise<{ ok: true; user: AuthUser } | { ok: false; status: number; error: string }> =>
    writeWithStore(
      (s) => s.registerAccount(input),
      () => sqliteDb.registerAccount(input)
    ),

  getOrderMeta: (orderId: number): Promise<{ kitchenName: string; customerKey: string } | null> =>
    readWithStore(
      (s) => s.getOrderMeta(orderId),
      () => sqliteDb.getOrderMeta(orderId)
    ),

  getKitchenNameById: (kitchenId: number): Promise<string | null> =>
    readWithStore(
      (s) => s.getKitchenNameById(kitchenId),
      () => sqliteDb.getKitchenNameById(kitchenId)
    ),

  getMenuItemKitchenName: (itemId: number): Promise<string | null> =>
    readWithStore(
      (s) => s.getMenuItemKitchenName(itemId),
      () => sqliteDb.getMenuItemKitchenName(itemId)
    ),

  updateProfile: (
    customerKey: string,
    payload: {
      fullName: string;
      phone: string;
      allergies: string[];
      strictGuardrail: boolean;
      dietaryPreference: string;
    }
  ): Promise<CustomerProfile> =>
    writeWithStore(
      (s) => s.updateProfile(customerKey, payload),
      () => sqliteDb.updateProfile(customerKey, payload)
    ),

  createAddress: (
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
  ): Promise<SavedAddress[]> =>
    writeWithStore(
      (s) => s.createAddress(customerKey, payload),
      () => sqliteDb.createAddress(customerKey, payload)
    ),

  setDefaultAddress: (customerKey: string, addressId: number): Promise<SavedAddress[]> =>
    writeWithStore(
      (s) => s.setDefaultAddress(customerKey, addressId),
      () => sqliteDb.setDefaultAddress(customerKey, addressId)
    ),

  deleteAddress: (customerKey: string, addressId: number): Promise<SavedAddress[]> =>
    writeWithStore(
      (s) => s.deleteAddress(customerKey, addressId),
      () => sqliteDb.deleteAddress(customerKey, addressId)
    ),

  toggleFavorite: (customerKey: string, kitchenId: number): Promise<number[]> =>
    writeWithStore(
      (s) => s.toggleFavorite(customerKey, kitchenId),
      () => sqliteDb.toggleFavorite(customerKey, kitchenId)
    ),

  placeOrder: (input: {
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
  }): Promise<{ ok: true; order: OrderRecord } | { ok: false; status: number; error: string }> =>
    writeWithStore(
      (s) => s.placeOrder(input),
      () => sqliteDb.placeOrder(input)
    ),

  updateOrderStatus: (orderId: number, status: OrderStatus): Promise<OrderRecord | null> =>
    writeWithStore(
      (s) => s.updateOrderStatus(orderId, status),
      () => sqliteDb.updateOrderStatus(orderId, status)
    ),

  cancelOrder: (
    orderId: number
  ): Promise<{ ok: true; order: OrderRecord } | { ok: false; status: number; error: string }> =>
    writeWithStore(
      (s) => s.cancelOrder(orderId),
      () => sqliteDb.cancelOrder(orderId)
    ),

  submitOrderFeedback: (
    orderId: number,
    rating: number,
    feedbackText: string
  ): Promise<OrderRecord | null> =>
    writeWithStore(
      (s) => s.submitOrderFeedback(orderId, rating, feedbackText),
      () => sqliteDb.submitOrderFeedback(orderId, rating, feedbackText)
    ),

  listGroupOrders: (): Promise<GroupOrder[]> =>
    readWithStore(
      (s) => s.listGroupOrders(),
      () => sqliteDb.listGroupOrders()
    ),

  createGroupOrder: (input: {
    title: string;
    kitchenId: number;
    hostName: string;
    splitMode: SplitMode;
  }): Promise<GroupOrder | null> =>
    writeWithStore(
      (s) => s.createGroupOrder(input),
      () => sqliteDb.createGroupOrder(input)
    ),

  addGroupOrderItem: (
    code: string,
    input: { participantName: string; menuItemId: number; quantity: number; allergyNote: string }
  ): Promise<{ ok: true; groupOrder: GroupOrder } | { ok: false; status: number; error: string }> =>
    writeWithStore(
      (s) => s.addGroupOrderItem(code, input),
      () => sqliteDb.addGroupOrderItem(code, input)
    ),

  removeGroupOrderItem: (code: string, itemId: number): Promise<GroupOrder | null> =>
    writeWithStore(
      (s) => s.removeGroupOrderItem(code, itemId),
      () => sqliteDb.removeGroupOrderItem(code, itemId)
    ),

  updateGroupOrderSplitMode: (code: string, splitMode: SplitMode): Promise<GroupOrder | null> =>
    writeWithStore(
      (s) => s.updateGroupOrderSplitMode(code, splitMode),
      () => sqliteDb.updateGroupOrderSplitMode(code, splitMode)
    ),

  updateKitchenCapacity: (kitchenId: number, capacityStatus: CapacityStatus): Promise<Kitchen | null> =>
    writeWithStore(
      (s) => s.updateKitchenCapacity(kitchenId, capacityStatus),
      () => sqliteDb.updateKitchenCapacity(kitchenId, capacityStatus)
    ),

  updateKitchen: (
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
  ): Promise<Kitchen | null> =>
    writeWithStore(
      (s) => s.updateKitchen(kitchenId, input),
      () => sqliteDb.updateKitchen(kitchenId, input)
    ),

  addMenuItem: (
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
  ): Promise<MenuItem | null> =>
    writeWithStore(
      (s) => s.addMenuItem(kitchenId, input),
      () => sqliteDb.addMenuItem(kitchenId, input)
    ),

  updateMenuItem: (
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
  ): Promise<MenuItem | null> =>
    writeWithStore(
      (s) => s.updateMenuItem(itemId, input),
      () => sqliteDb.updateMenuItem(itemId, input)
    ),

  deleteMenuItem: (itemId: number): Promise<boolean> =>
    writeWithStore(
      (s) => s.deleteMenuItem(itemId),
      () => sqliteDb.deleteMenuItem(itemId)
    ),

  toggleMenuItemAvailability: (itemId: number, isAvailable: boolean): Promise<MenuItem | null> =>
    writeWithStore(
      (s) => s.toggleMenuItemAvailability(itemId, isAvailable),
      () => sqliteDb.toggleMenuItemAvailability(itemId, isAvailable)
    ),

  onboardKitchen: (input: {
    name: string;
    locality: string;
    pinCode: string;
    cuisine: string;
    description: string;
    prepMinutes: number;
  }): Promise<Kitchen> =>
    writeWithStore(
      (s) => s.onboardKitchen(input),
      () => sqliteDb.onboardKitchen(input)
    ),

  updateAccount: (
    accountId: number,
    payload: { role: AccountRole; status: AccountStatus; assignedKitchenName: string | null }
  ): Promise<AccountRecord | null> =>
    writeWithStore(
      (s) => s.updateAccount(accountId, payload),
      () => sqliteDb.updateAccount(accountId, payload)
    ),
};
