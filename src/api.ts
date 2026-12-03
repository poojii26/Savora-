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
} from './types.ts';

const AUTH_TOKEN_STORAGE_KEY = 'savora_auth_token';
const GUEST_CLIENT_STORAGE_KEY = 'savora_guest_client_id';

function readStoredString(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStoredString(key: string, value: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (value === null) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage errors in restricted privacy contexts
  }
}

function getOrCreateGuestClientId(): string {
  const existing = readStoredString(GUEST_CLIENT_STORAGE_KEY);
  if (existing && /^guest_[a-zA-Z0-9_-]{4,32}$/.test(existing)) {
    return existing;
  }
  const generated = `guest_${Math.random().toString(36).slice(2, 10)}`;
  writeStoredString(GUEST_CLIENT_STORAGE_KEY, generated);
  return generated;
}

let authToken: string | null = readStoredString(AUTH_TOKEN_STORAGE_KEY);
const GUEST_CLIENT_ID = getOrCreateGuestClientId();

export function setAuthToken(token: string | null): void {
  authToken = token;
  writeStoredString(AUTH_TOKEN_STORAGE_KEY, token);
}

export function getAuthToken(): string | null {
  return authToken;
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-savora-client': GUEST_CLIENT_ID,
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const res = await fetch(url, {
    ...options,
    credentials: 'same-origin',
    headers: {
      ...headers,
      ...(options?.headers as Record<string, string> | undefined),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(typeof data?.error === 'string' ? data.error : 'Request failed.') as Error & {
      needsPasswordSetup?: boolean;
      status?: number;
    };
    err.needsPasswordSetup = Boolean(data?.needsPasswordSetup);
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export const api = {
  getRolesSummary: () => request<{ roles: RoleHint[] }>('/api/auth/roles-summary'),

  getMe: () => request<{ user: AuthUser | null }>('/api/auth/me'),

  login: async (payload: { email: string; password: string }) => {
    const res = await request<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setAuthToken(res.token);
    return res;
  },

  claimPassword: async (payload: { email: string; password: string }) => {
    const res = await request<{ token: string; user: AuthUser }>('/api/auth/claim', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setAuthToken(res.token);
    return res;
  },

  register: async (payload: {
    fullName: string;
    email: string;
    phone: string;
    role: 'customer' | 'kitchen_staff';
    assignedKitchenName?: string | null;
    password: string;
  }) => {
    const res = await request<{ token: string; user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setAuthToken(res.token);
    return res;
  },

  logout: async () => {
    setAuthToken(null);
    return request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },

  bootstrap: () => request<BootstrapPayload>('/api/bootstrap'),

  getHistory: () =>
    request<{
      currentUser: AuthUser | null;
      storageDriver: 'sqlite' | 'supabase';
      supabaseStatus?: {
        configured: boolean;
        connected: boolean;
        keyRole?: 'service_role' | 'anon' | 'unknown' | 'unconfigured';
        envStatus?: { hasUrl: boolean; hasValidUrl: boolean; hasKey: boolean };
        lastError: string | null;
      };
      orders: OrderRecord[];
      groupOrders: GroupOrder[];
      kitchens: Kitchen[];
      accounts: AccountRecord[];
      metrics: BootstrapPayload['metrics'];
    }>('/api/history'),

  syncSupabaseHistory: () =>
    request<{ ok: boolean; syncedOrders: number; syncedGroupOrders: number }>('/api/admin/sync-supabase', {
      method: 'POST',
    }),

  updateProfile: (payload: {
    fullName: string;
    phone: string;
    allergies: string[];
    strictGuardrail: boolean;
    dietaryPreference: string;
  }) =>
    request<{ profile: CustomerProfile }>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  createAddress: (payload: {
    label: string;
    recipientName: string;
    streetLine: string;
    locality: string;
    pinCode: string;
    landmark: string;
    isDefault: boolean;
  }) =>
    request<{ addresses: SavedAddress[] }>('/api/addresses', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  setDefaultAddress: (addressId: number) =>
    request<{ addresses: SavedAddress[] }>(`/api/addresses/${addressId}/default`, {
      method: 'PATCH',
    }),

  deleteAddress: (addressId: number) =>
    request<{ addresses: SavedAddress[] }>(`/api/addresses/${addressId}`, {
      method: 'DELETE',
    }),

  toggleFavorite: (kitchenId: number) =>
    request<{ favoriteKitchenIds: number[] }>('/api/favorites/toggle', {
      method: 'POST',
      body: JSON.stringify({ kitchenId }),
    }),

  placeOrder: (payload: {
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
    items: { menuItemId: number; quantity: number }[];
  }) =>
    request<{ order: OrderRecord }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateOrderStatus: (orderId: number, status: OrderStatus) =>
    request<{ order: OrderRecord }>(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  cancelOrder: (orderId: number) =>
    request<{ order: OrderRecord }>(`/api/orders/${orderId}/cancel`, {
      method: 'POST',
    }),

  submitFeedback: (orderId: number, rating: number, feedbackText: string) =>
    request<{ order: OrderRecord }>(`/api/orders/${orderId}/feedback`, {
      method: 'POST',
      body: JSON.stringify({ rating, feedbackText }),
    }),

  createGroupOrder: (payload: {
    title: string;
    kitchenId: number;
    hostName: string;
    splitMode: SplitMode;
  }) =>
    request<{ groupOrder: GroupOrder }>('/api/group-orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  addGroupItem: (
    code: string,
    payload: { participantName: string; menuItemId: number; quantity: number; allergyNote: string }
  ) =>
    request<{ groupOrder: GroupOrder }>(`/api/group-orders/${encodeURIComponent(code)}/items`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  removeGroupItem: (code: string, itemId: number) =>
    request<{ groupOrder: GroupOrder }>(
      `/api/group-orders/${encodeURIComponent(code)}/items/${itemId}`,
      { method: 'DELETE' }
    ),

  updateGroupSplit: (code: string, splitMode: SplitMode) =>
    request<{ groupOrder: GroupOrder }>(`/api/group-orders/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      body: JSON.stringify({ splitMode }),
    }),

  checkoutGroupOrder: (
    code: string,
    payload: {
      customerName: string;
      customerPhone: string;
      deliveryAddress: string;
      pinCode: string;
    }
  ) =>
    request<{ order: OrderRecord }>(`/api/group-orders/${encodeURIComponent(code)}/checkout`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateKitchenCapacity: (kitchenId: number, capacityStatus: CapacityStatus) =>
    request<{ kitchen: Kitchen }>(`/api/kitchens/${kitchenId}/capacity`, {
      method: 'PATCH',
      body: JSON.stringify({ capacityStatus }),
    }),

  updateKitchen: (
    kitchenId: number,
    payload: {
      name: string;
      locality: string;
      pinCode: string;
      cuisine: string;
      description: string;
      prepMinutes: number;
      capacityStatus: CapacityStatus;
    }
  ) =>
    request<{ kitchen: Kitchen }>(`/api/admin/kitchens/${kitchenId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  addMenuItem: (
    kitchenId: number,
    payload: {
      name: string;
      category: string;
      description: string;
      priceInr: number;
      allergens: string[];
      dietaryTags: string[];
      prepMinutes: number;
      imageUrl?: string;
    }
  ) =>
    request<{ menuItem: MenuItem }>(`/api/kitchens/${kitchenId}/menu`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateMenuItem: (
    itemId: number,
    payload: {
      name: string;
      category: string;
      description: string;
      priceInr: number;
      allergens: string[];
      prepMinutes: number;
      isAvailable: boolean;
      imageUrl?: string;
    }
  ) =>
    request<{ menuItem: MenuItem }>(`/api/menu-items/${itemId}/edit`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteMenuItem: (itemId: number) =>
    request<{ ok: boolean }>(`/api/menu-items/${itemId}`, {
      method: 'DELETE',
    }),

  toggleMenuItemAvailability: (itemId: number, isAvailable: boolean) =>
    request<{ menuItem: MenuItem }>(`/api/menu-items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify({ isAvailable }),
    }),

  onboardKitchen: (payload: {
    name: string;
    locality: string;
    pinCode: string;
    cuisine: string;
    description: string;
    prepMinutes: number;
  }) =>
    request<{ kitchen: Kitchen }>('/api/admin/kitchens', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAccount: (
    accountId: number,
    payload: { role: AccountRole; status: AccountStatus; assignedKitchenName: string | null }
  ) =>
    request<{ account: AccountRecord }>(`/api/admin/accounts/${accountId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
};
