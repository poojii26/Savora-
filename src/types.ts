export type CapacityStatus = 'open' | 'busy' | 'paused';

export type OrderStatus =
  | 'placed'
  | 'accepted'
  | 'preparing'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export type SplitMode = 'itemized' | 'equal';
export type AccountRole = 'customer' | 'kitchen_staff' | 'admin';
export type AccountStatus = 'active' | 'suspended';
export type PaymentMethod = 'COD' | 'UPI';

export interface MenuItem {
  id: number;
  kitchenId: number;
  name: string;
  category: string;
  description: string;
  priceInr: number;
  allergens: string[];
  dietaryTags: string[];
  isAvailable: boolean;
  isSignature: boolean;
  prepMinutes: number;
  imageUrl: string;
}

export interface Kitchen {
  id: number;
  slug: string;
  name: string;
  locality: string;
  pinCode: string;
  cuisine: string;
  description: string;
  prepMinutes: number;
  rating: number;
  reviewCount: number;
  capacityStatus: CapacityStatus;
  imageUrl: string;
  isFeatured: boolean;
  menuItems: MenuItem[];
}

export interface CustomerProfile {
  customerKey: string;
  fullName: string;
  phone: string;
  allergies: string[];
  strictGuardrail: boolean;
  dietaryPreference: string;
  updatedAt: string;
}

export interface SavedAddress {
  id: number;
  label: string;
  recipientName: string;
  streetLine: string;
  locality: string;
  pinCode: string;
  landmark: string;
  isDefault: boolean;
}

export interface AccountRecord {
  id: number;
  fullName: string;
  email: string;
  phone: string;
  role: AccountRole;
  status: AccountStatus;
  assignedKitchenName: string | null;
  createdAt: string;
}

export interface OrderItem {
  id: number;
  menuItemId: number;
  itemName: string;
  unitPriceInr: number;
  quantity: number;
  participantName: string | null;
  allergens: string[];
}

export interface OrderRecord {
  id: number;
  orderCode: string;
  customerName: string;
  customerPhone: string;
  kitchenId: number;
  kitchenName: string;
  locality: string;
  deliveryAddress: string;
  pinCode: string;
  status: OrderStatus;
  deliveryPin: string;
  estimatedMinutes: number;
  subtotalInr: number;
  deliveryFeeInr: number;
  discountInr: number;
  totalInr: number;
  paymentMethod: PaymentMethod;
  couponCode: string | null;
  ecoDelivery: boolean;
  allergyNotes: string;
  groupOrderCode: string | null;
  splitMode: SplitMode | null;
  rating: number | null;
  feedbackText: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
}

export interface GroupOrderItem {
  id: number;
  participantName: string;
  menuItemId: number;
  itemName: string;
  unitPriceInr: number;
  quantity: number;
  allergens: string[];
  allergyNote: string;
}

export interface GroupOrder {
  id: number;
  code: string;
  title: string;
  kitchenId: number;
  kitchenName: string;
  hostName: string;
  splitMode: SplitMode;
  status: 'open' | 'locked' | 'ordered';
  createdAt: string;
  items: GroupOrderItem[];
}

export interface KitchenMetric {
  kitchenId: number;
  kitchenName: string;
  locality: string;
  orderCount: number;
  grossRevenueInr: number;
  rating: number;
  capacityStatus: CapacityStatus;
}

export interface AuthUser {
  id: number;
  fullName: string;
  email: string;
  phone: string;
  role: AccountRole;
  status: AccountStatus;
  assignedKitchenName: string | null;
}

export interface RoleHint {
  id: number;
  fullName: string;
  email: string;
  role: AccountRole;
  assignedKitchenName: string | null;
  needsPasswordSetup: boolean;
}

export interface BootstrapPayload {
  currentUser: AuthUser | null;
  storageDriver: 'sqlite' | 'supabase';
  kitchens: Kitchen[];
  profile: CustomerProfile;
  addresses: SavedAddress[];
  favoriteKitchenIds: number[];
  orders: OrderRecord[];
  groupOrders: GroupOrder[];
  accounts: AccountRecord[];
  metrics: {
    totalOrders: number;
    activeOrders: number;
    grossRevenueInr: number;
    ecoOrdersCount: number;
    allergyFlaggedCount: number;
    kitchenMetrics: KitchenMetric[];
  };
}
