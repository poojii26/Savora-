import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword, signSessionToken, verifyPassword, verifySessionToken } from './server/auth.ts';
import { store } from './server/store.ts';
import type {
  AccountRole,
  AccountStatus,
  AuthUser,
  CapacityStatus,
  OrderStatus,
  PaymentMethod,
  SplitMode,
} from './src/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_ALLERGENS = new Set([
  'Peanuts',
  'Tree Nuts',
  'Dairy',
  'Gluten',
  'Shellfish',
  'Soy',
  'Sesame',
]);
const ALLOWED_STATUSES = new Set<OrderStatus>([
  'placed',
  'accepted',
  'preparing',
  'out_for_delivery',
  'delivered',
  'cancelled',
]);
const ALLOWED_CAPACITIES = new Set<CapacityStatus>(['open', 'busy', 'paused']);
const ALLOWED_SPLITS = new Set<SplitMode>(['itemized', 'equal']);
const ALLOWED_ROLES = new Set<AccountRole>(['customer', 'kitchen_staff', 'admin']);
const ALLOWED_ACCOUNT_STATUSES = new Set<AccountStatus>(['active', 'suspended']);
const BENGALURU_PIN_RE = /^560\d{3}$/;

interface AuthenticatedRequest extends Request {
  authUser?: AuthUser | null;
}

const SESSION_COOKIE_NAME = 'savora_session';

function parseCookieToken(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (key === SESSION_COOKIE_NAME) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function extractRequestToken(req: Request): string | null {
  const authHeader = req.header('authorization');
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    const raw = authHeader.slice(7).trim();
    if (raw) return raw;
  }
  return parseCookieToken(req.headers.cookie);
}

function isHttpsRequest(req: Request): boolean {
  const proto = req.header('x-forwarded-proto') || '';
  return req.secure || proto.split(',')[0]?.trim() === 'https';
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    https ? 'SameSite=None' : 'SameSite=Lax',
    `Max-Age=${24 * 60 * 60}`,
  ];
  if (https || process.env.NODE_ENV === 'production') {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    https ? 'SameSite=None' : 'SameSite=Lax',
    'Max-Age=0',
  ];
  if (https || process.env.NODE_ENV === 'production') {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function getGuestKey(req: Request): string {
  const raw = req.header('x-savora-client');
  if (typeof raw === 'string' && /^guest_[a-zA-Z0-9_-]{4,32}$/.test(raw)) {
    return raw;
  }
  return 'guest_public';
}

function resolveCustomerKey(req: AuthenticatedRequest): string {
  const user = req.authUser;
  if (user) {
    if (user.email.toLowerCase() === 'aarav.k@bengalurumail.in') {
      return 'default';
    }
    return `acct_${user.id}`;
  }
  return getGuestKey(req);
}

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function requireRole(allowedRoles: AccountRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
      return;
    }
    if (user.status !== 'active') {
      res.status(403).json({ error: 'Your account is currently suspended.' });
      return;
    }
    if (!allowedRoles.includes(user.role)) {
      res.status(403).json({ error: 'Insufficient permissions for this dashboard action.' });
      return;
    }
    next();
  };
}

async function canAccessKitchen(user: AuthUser, kitchenName: string | null): Promise<boolean> {
  if (user.role === 'admin') return true;
  if (user.role !== 'kitchen_staff') return false;
  if (!user.assignedKitchenName) return true;
  return Boolean(kitchenName && kitchenName === user.assignedKitchenName);
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.use(async (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    try {
      const token = extractRequestToken(req);
      if (!token) {
        req.authUser = null;
        next();
        return;
      }
      const payload = verifySessionToken(token);
      if (!payload) {
        req.authUser = null;
        next();
        return;
      }
      const user = await store.getAccountById(payload.id);
      if (!user || user.status !== 'active') {
        req.authUser = null;
        next();
        return;
      }
      req.authUser = user;
      next();
    } catch {
      req.authUser = null;
      next();
    }
  });

  app.get('/api/health', async (_req: Request, res: Response) => {
    try {
      const diagnostics = await store.getHealthDiagnostics();
      res.json(diagnostics);
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Health check failed.',
      });
    }
  });

  app.get('/api/auth/roles-summary', async (_req: Request, res: Response) => {
    try {
      const roles = await store.getRoleHints();
      res.json({ roles });
    } catch (err) {
      console.error('Roles summary error:', err);
      res.status(500).json({ error: 'Failed to load account directory.' });
    }
  });

  app.get('/api/auth/me', (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.authUser ?? null });
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      const email = cleanText(req.body?.email, 120).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!email || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const account = await store.getAccountByEmailWithHash(email);
      if (!account) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      if (account.status !== 'active') {
        res.status(403).json({ error: 'This account is suspended. Contact platform admin.' });
        return;
      }
      if (!account.passwordHash) {
        res.status(409).json({
          error: 'First-time sign in: please claim a password for this account first.',
          needsPasswordSetup: true,
        });
        return;
      }
      if (!verifyPassword(password, account.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const user: AuthUser = {
        id: account.id,
        fullName: account.fullName,
        email: account.email,
        phone: account.phone,
        role: account.role,
        status: account.status,
        assignedKitchenName: account.assignedKitchenName,
      };
      const token = signSessionToken({ id: user.id, email: user.email, role: user.role });
      setSessionCookie(req, res, token);
      res.json({ token, user });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Unable to complete sign in.' });
    }
  });

  app.post('/api/auth/claim', async (req: Request, res: Response) => {
    try {
      const email = cleanText(req.body?.email, 120).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!email || password.length < 6 || password.length > 128) {
        res.status(400).json({ error: 'Provide an email and a password of at least 6 characters.' });
        return;
      }

      const account = await store.getAccountByEmailWithHash(email);
      if (!account) {
        res.status(404).json({ error: 'Account email not found.' });
        return;
      }
      if (account.status !== 'active') {
        res.status(403).json({ error: 'This account is suspended.' });
        return;
      }
      if (account.passwordHash) {
        res.status(409).json({ error: 'Password is already configured. Please sign in normally.' });
        return;
      }

      const passwordHash = hashPassword(password);
      const updatedUser = await store.setAccountPasswordHash(account.id, passwordHash);
      if (!updatedUser) {
        res.status(409).json({ error: 'Password was already set. Please sign in.' });
        return;
      }

      const token = signSessionToken({
        id: updatedUser.id,
        email: updatedUser.email,
        role: updatedUser.role,
      });
      setSessionCookie(req, res, token);
      res.json({ token, user: updatedUser });
    } catch (err) {
      console.error('Claim password error:', err);
      res.status(500).json({ error: 'Unable to claim password for account.' });
    }
  });

  app.post('/api/auth/register', async (req: Request, res: Response) => {
    try {
      const fullName = cleanText(req.body?.fullName, 80);
      const email = cleanText(req.body?.email, 120).toLowerCase();
      const phone = cleanText(req.body?.phone, 24);
      const rawRole = cleanText(req.body?.role, 24);
      const role: 'customer' | 'kitchen_staff' =
        rawRole === 'kitchen_staff' ? 'kitchen_staff' : 'customer';
      const assignedKitchenName =
        role === 'kitchen_staff' ? cleanText(req.body?.assignedKitchenName, 80) || null : null;
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (fullName.length < 2 || !email.includes('@') || phone.length < 7 || password.length < 6) {
        res.status(400).json({
          error: 'Full name, valid email, phone number, and password (6+ characters) are required.',
        });
        return;
      }

      const result = await store.registerAccount({
        fullName,
        email,
        phone,
        role,
        assignedKitchenName,
        passwordHash: hashPassword(password),
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      await store.updateProfile(`acct_${result.user.id}`, {
        fullName: result.user.fullName,
        phone: result.user.phone,
        allergies: [],
        strictGuardrail: true,
        dietaryPreference: 'No preference',
      });

      const token = signSessionToken({
        id: result.user.id,
        email: result.user.email,
        role: result.user.role,
      });
      setSessionCookie(req, res, token);
      res.status(201).json({ token, user: result.user });
    } catch (err) {
      console.error('Register error:', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to create account.' });
    }
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/bootstrap', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const payload = await store.getBootstrapData(
        resolveCustomerKey(req),
        req.authUser ?? null
      );
      res.json(payload);
    } catch (err) {
      console.error('Bootstrap error:', err);
      res.status(500).json({ error: 'Failed to load Savora workspace data.' });
    }
  });

  app.get(
    '/api/history',
    requireRole(['customer', 'kitchen_staff', 'admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const payload = await store.getBootstrapData(
          resolveCustomerKey(req),
          req.authUser ?? null
        );
        res.json({
          currentUser: payload.currentUser,
          storageDriver: payload.storageDriver,
          supabaseStatus: store.getSupabaseStatus(),
          orders: payload.orders,
          groupOrders: payload.groupOrders,
          kitchens: payload.kitchens,
          accounts: payload.accounts,
          metrics: payload.metrics,
        });
      } catch (err) {
        console.error('History load error:', err);
        res.status(500).json({ error: 'Failed to load backend history.' });
      }
    }
  );

  app.post('/api/admin/sync-supabase', requireRole(['admin']), async (_req: Request, res: Response) => {
    const result = await store.syncLocalHistoryToSupabase();
    if (!result.ok) {
      res.status(400).json({ error: result.error || 'Supabase sync failed.' });
      return;
    }
    res.json(result);
  });

  app.put('/api/profile', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const fullName = cleanText(req.body?.fullName, 80);
      const phone = cleanText(req.body?.phone, 24);
      const dietaryPreference = cleanText(req.body?.dietaryPreference, 40) || 'No preference';
      const strictGuardrail = Boolean(req.body?.strictGuardrail);
      const rawAllergies = Array.isArray(req.body?.allergies) ? req.body.allergies : [];
      const allergies = rawAllergies
        .map((a: unknown) => cleanText(a, 30))
        .filter((a: string) => ALLOWED_ALLERGENS.has(a));

      if (fullName.length < 2 || phone.length < 7) {
        res.status(400).json({ error: 'Please provide a valid full name and phone number.' });
        return;
      }

      const profile = await store.updateProfile(resolveCustomerKey(req), {
        fullName,
        phone,
        allergies,
        strictGuardrail,
        dietaryPreference,
      });
      res.json({ profile });
    } catch (err) {
      console.error('Profile update error:', err);
      res.status(500).json({ error: 'Failed to update allergy profile.' });
    }
  });

  app.post('/api/addresses', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const label = cleanText(req.body?.label, 40);
      const recipientName = cleanText(req.body?.recipientName, 80);
      const streetLine = cleanText(req.body?.streetLine, 160);
      const locality = cleanText(req.body?.locality, 60);
      const pinCode = cleanText(req.body?.pinCode, 6);
      const landmark = cleanText(req.body?.landmark, 100);
      const isDefault = Boolean(req.body?.isDefault);

      if (!label || !recipientName || !streetLine || !locality) {
        res.status(400).json({ error: 'All address fields are required.' });
        return;
      }
      if (!BENGALURU_PIN_RE.test(pinCode)) {
        res.status(400).json({ error: 'Enter a valid 6-digit Bengaluru PIN code starting with 560.' });
        return;
      }

      const addresses = await store.createAddress(resolveCustomerKey(req), {
        label,
        recipientName,
        streetLine,
        locality,
        pinCode,
        landmark,
        isDefault,
      });
      res.status(201).json({ addresses });
    } catch (err) {
      console.error('Address create error:', err);
      res.status(500).json({ error: 'Failed to save delivery address.' });
    }
  });

  app.patch('/api/addresses/:id/default', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const addressId = Number(req.params.id);
      if (!Number.isInteger(addressId) || addressId <= 0) {
        res.status(400).json({ error: 'Invalid address ID.' });
        return;
      }
      const addresses = await store.setDefaultAddress(resolveCustomerKey(req), addressId);
      res.json({ addresses });
    } catch (err) {
      console.error('Default address error:', err);
      res.status(500).json({ error: 'Failed to update default address.' });
    }
  });

  app.delete('/api/addresses/:id', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const addressId = Number(req.params.id);
      if (!Number.isInteger(addressId) || addressId <= 0) {
        res.status(400).json({ error: 'Invalid address ID.' });
        return;
      }
      const addresses = await store.deleteAddress(resolveCustomerKey(req), addressId);
      res.json({ addresses });
    } catch (err) {
      console.error('Delete address error:', err);
      res.status(500).json({ error: 'Failed to remove address.' });
    }
  });

  app.post('/api/favorites/toggle', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const kitchenId = Number(req.body?.kitchenId);
      if (!Number.isInteger(kitchenId) || kitchenId <= 0) {
        res.status(400).json({ error: 'Invalid kitchen ID.' });
        return;
      }
      const favoriteKitchenIds = await store.toggleFavorite(resolveCustomerKey(req), kitchenId);
      res.json({ favoriteKitchenIds });
    } catch (err) {
      console.error('Favorite toggle error:', err);
      res.status(500).json({ error: 'Failed to update favorites.' });
    }
  });

  app.post('/api/orders', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const customerName = cleanText(req.body?.customerName, 80);
      const customerPhone = cleanText(req.body?.customerPhone, 24);
      const kitchenId = Number(req.body?.kitchenId);
      const deliveryAddress = cleanText(req.body?.deliveryAddress, 240);
      const pinCode = cleanText(req.body?.pinCode, 6);
      const allergyNotes = cleanText(req.body?.allergyNotes, 240);
      const acknowledgeAllergenWarning = Boolean(req.body?.acknowledgeAllergenWarning);
      const paymentMethod: PaymentMethod = req.body?.paymentMethod === 'UPI' ? 'UPI' : 'COD';
      const couponCode = cleanText(req.body?.couponCode, 24) || null;
      const ecoDelivery = req.body?.ecoDelivery !== false;
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

      if (!customerName || customerPhone.length < 7 || !deliveryAddress) {
        res.status(400).json({ error: 'Customer name, phone, and delivery address are required.' });
        return;
      }
      if (!BENGALURU_PIN_RE.test(pinCode)) {
        res.status(400).json({ error: 'Please provide a valid Bengaluru PIN code (560xxx).' });
        return;
      }
      if (!Number.isInteger(kitchenId) || kitchenId <= 0 || rawItems.length === 0) {
        res.status(400).json({ error: 'Add at least one dish before placing an order.' });
        return;
      }

      const items: { menuItemId: number; quantity: number }[] = [];
      for (const entry of rawItems) {
        const menuItemId = Number(entry?.menuItemId);
        const quantity = Number(entry?.quantity);
        if (
          !Number.isInteger(menuItemId) ||
          menuItemId <= 0 ||
          !Number.isInteger(quantity) ||
          quantity < 1 ||
          quantity > 25
        ) {
          res.status(400).json({ error: 'Invalid dish quantity in cart.' });
          return;
        }
        items.push({ menuItemId, quantity });
      }

      const result = await store.placeOrder({
        customerKey: resolveCustomerKey(req),
        customerName,
        customerPhone,
        kitchenId,
        deliveryAddress,
        pinCode,
        allergyNotes,
        acknowledgeAllergenWarning,
        paymentMethod,
        couponCode,
        ecoDelivery,
        items,
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      res.status(201).json({ order: result.order });
    } catch (err) {
      console.error('Place order error:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to place order. Please try again.',
      });
    }
  });

  app.post(
    '/api/orders/:id/cancel',
    requireRole(['customer', 'kitchen_staff', 'admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const orderId = Number(req.params.id);
        if (!Number.isInteger(orderId) || orderId <= 0) {
          res.status(400).json({ error: 'Invalid order ID.' });
          return;
        }
        const meta = await store.getOrderMeta(orderId);
        if (!meta) {
          res.status(404).json({ error: 'Order not found.' });
          return;
        }
        if (req.authUser!.role !== 'admin' && meta.customerKey !== resolveCustomerKey(req)) {
          res.status(403).json({ error: 'You can only cancel your own orders.' });
          return;
        }
        const result = await store.cancelOrder(orderId);
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.json({ order: result.order });
      } catch (err) {
        console.error('Cancel order error:', err);
        res.status(500).json({ error: 'Failed to cancel order.' });
      }
    }
  );

  app.patch(
    '/api/orders/:id/status',
    requireRole(['kitchen_staff', 'admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const orderId = Number(req.params.id);
        const status = cleanText(req.body?.status, 30) as OrderStatus;
        if (!Number.isInteger(orderId) || orderId <= 0 || !ALLOWED_STATUSES.has(status)) {
          res.status(400).json({ error: 'Invalid order ID or status.' });
          return;
        }
        const meta = await store.getOrderMeta(orderId);
        if (!meta) {
          res.status(404).json({ error: 'Order not found.' });
          return;
        }
        if (!(await canAccessKitchen(req.authUser!, meta.kitchenName))) {
          res.status(403).json({ error: 'You can only update orders assigned to your kitchen.' });
          return;
        }
        const order = await store.updateOrderStatus(orderId, status);
        if (!order) {
          res.status(404).json({ error: 'Order not found.' });
          return;
        }
        res.json({ order });
      } catch (err) {
        console.error('Update order status error:', err);
        res.status(500).json({ error: 'Failed to update order status.' });
      }
    }
  );

  app.post(
    '/api/orders/:id/feedback',
    requireRole(['customer', 'kitchen_staff', 'admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const orderId = Number(req.params.id);
        const rating = Number(req.body?.rating);
        const feedbackText = cleanText(req.body?.feedbackText, 400);
        if (!Number.isInteger(orderId) || orderId <= 0 || !Number.isInteger(rating) || rating < 1 || rating > 5) {
          res.status(400).json({ error: 'Please select a rating between 1 and 5.' });
          return;
        }
        const meta = await store.getOrderMeta(orderId);
        if (!meta) {
          res.status(404).json({ error: 'Order not found.' });
          return;
        }
        if (req.authUser!.role !== 'admin' && meta.customerKey !== resolveCustomerKey(req)) {
          res.status(403).json({ error: 'You can only rate your own orders.' });
          return;
        }
        const order = await store.submitOrderFeedback(orderId, rating, feedbackText);
        if (!order) {
          res.status(404).json({ error: 'Order not found.' });
          return;
        }
        res.json({ order });
      } catch (err) {
        console.error('Feedback error:', err);
        res.status(500).json({ error: 'Failed to save feedback.' });
      }
    }
  );

  app.post('/api/group-orders', async (req: Request, res: Response) => {
    try {
      const title = cleanText(req.body?.title, 80);
      const hostName = cleanText(req.body?.hostName, 60);
      const kitchenId = Number(req.body?.kitchenId);
      const splitMode = (cleanText(req.body?.splitMode, 20) || 'itemized') as SplitMode;

      if (!title || !hostName || !Number.isInteger(kitchenId) || kitchenId <= 0 || !ALLOWED_SPLITS.has(splitMode)) {
        res.status(400).json({ error: 'Group title, host name, and kitchen are required.' });
        return;
      }

      const groupOrder = await store.createGroupOrder({ title, kitchenId, hostName, splitMode });
      if (!groupOrder) {
        res.status(404).json({ error: 'Selected kitchen not found.' });
        return;
      }
      res.status(201).json({ groupOrder });
    } catch (err) {
      console.error('Create group order error:', err);
      res.status(500).json({ error: 'Failed to create group order.' });
    }
  });

  app.post('/api/group-orders/:code/items', async (req: Request, res: Response) => {
    try {
      const code = cleanText(req.params.code, 24);
      const participantName = cleanText(req.body?.participantName, 60);
      const menuItemId = Number(req.body?.menuItemId);
      const quantity = Number(req.body?.quantity || 1);
      const allergyNote = cleanText(req.body?.allergyNote, 120);

      if (
        !participantName ||
        !Number.isInteger(menuItemId) ||
        menuItemId <= 0 ||
        !Number.isInteger(quantity) ||
        quantity < 1 ||
        quantity > 20
      ) {
        res.status(400).json({ error: 'Participant name, valid dish, and quantity are required.' });
        return;
      }

      const result = await store.addGroupOrderItem(code, {
        participantName,
        menuItemId,
        quantity,
        allergyNote,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(201).json({ groupOrder: result.groupOrder });
    } catch (err) {
      console.error('Add group item error:', err);
      res.status(500).json({ error: 'Failed to add dish to group order.' });
    }
  });

  app.delete('/api/group-orders/:code/items/:itemId', async (req: Request, res: Response) => {
    try {
      const code = cleanText(req.params.code, 24);
      const itemId = Number(req.params.itemId);
      if (!Number.isInteger(itemId) || itemId <= 0) {
        res.status(400).json({ error: 'Invalid item ID.' });
        return;
      }
      const groupOrder = await store.removeGroupOrderItem(code, itemId);
      if (!groupOrder) {
        res.status(404).json({ error: 'Open group order item not found.' });
        return;
      }
      res.json({ groupOrder });
    } catch (err) {
      console.error('Remove group item error:', err);
      res.status(500).json({ error: 'Failed to remove group item.' });
    }
  });

  app.patch('/api/group-orders/:code', async (req: Request, res: Response) => {
    try {
      const code = cleanText(req.params.code, 24);
      const splitMode = cleanText(req.body?.splitMode, 20) as SplitMode;
      if (!ALLOWED_SPLITS.has(splitMode)) {
        res.status(400).json({ error: 'Invalid split mode.' });
        return;
      }
      const groupOrder = await store.updateGroupOrderSplitMode(code, splitMode);
      if (!groupOrder) {
        res.status(404).json({ error: 'Group order not found.' });
        return;
      }
      res.json({ groupOrder });
    } catch (err) {
      console.error('Update group order error:', err);
      res.status(500).json({ error: 'Failed to update split mode.' });
    }
  });

  app.post('/api/group-orders/:code/checkout', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const code = cleanText(req.params.code, 24);
      const allGroups = await store.listGroupOrders();
      const grp = allGroups.find((g) => g.code === code);
      if (!grp) {
        res.status(404).json({ error: 'Group order not found.' });
        return;
      }
      if (grp.status !== 'open' || grp.items.length === 0) {
        res.status(400).json({ error: 'Group order must be open and contain at least one dish.' });
        return;
      }

      const customerName = cleanText(req.body?.customerName, 80) || grp.hostName;
      const customerPhone = cleanText(req.body?.customerPhone, 24);
      const deliveryAddress = cleanText(req.body?.deliveryAddress, 240);
      const pinCode = cleanText(req.body?.pinCode, 6);

      if (customerPhone.length < 7 || !deliveryAddress || !BENGALURU_PIN_RE.test(pinCode)) {
        res.status(400).json({ error: 'Valid phone, delivery address, and Bengaluru PIN (560xxx) are required.' });
        return;
      }

      const combinedNotes = grp.items
        .filter((i) => i.allergyNote)
        .map((i) => `${i.participantName}: ${i.allergyNote}`)
        .join(' | ');

      const result = await store.placeOrder({
        customerKey: resolveCustomerKey(req),
        customerName,
        customerPhone,
        kitchenId: grp.kitchenId,
        deliveryAddress,
        pinCode,
        allergyNotes: combinedNotes,
        acknowledgeAllergenWarning: true,
        groupOrderCode: grp.code,
        splitMode: grp.splitMode,
        items: grp.items.map((i) => ({
          menuItemId: i.menuItemId,
          quantity: i.quantity,
          participantName: i.participantName,
        })),
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      res.status(201).json({ order: result.order });
    } catch (err) {
      console.error('Group checkout error:', err);
      res.status(500).json({ error: 'Failed to place group order.' });
    }
  });

  app.patch(
    '/api/kitchens/:id/capacity',
    requireRole(['kitchen_staff', 'admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const kitchenId = Number(req.params.id);
        const capacityStatus = cleanText(req.body?.capacityStatus, 20) as CapacityStatus;
        if (!Number.isInteger(kitchenId) || kitchenId <= 0 || !ALLOWED_CAPACITIES.has(capacityStatus)) {
          res.status(400).json({ error: 'Invalid kitchen ID or capacity status.' });
          return;
        }
        const kitchenName = await store.getKitchenNameById(kitchenId);
        if (!kitchenName) {
          res.status(404).json({ error: 'Kitchen not found.' });
          return;
        }
        if (!(await canAccessKitchen(req.authUser!, kitchenName))) {
          res.status(403).json({ error: 'You can only manage capacity for your assigned kitchen.' });
          return;
        }
        const kitchen = await store.updateKitchenCapacity(kitchenId, capacityStatus);
        if (!kitchen) {
          res.status(404).json({ error: 'Kitchen not found.' });
          return;
        }
        res.json({ kitchen });
      } catch (err) {
        console.error('Kitchen capacity error:', err);
        res.status(500).json({ error: 'Failed to update kitchen capacity.' });
      }
    }
  );

  app.post(
    '/api/kitchens/:id/menu',
    requireRole(['kitchen_staff', 'admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const kitchenId = Number(req.params.id);
        const name = cleanText(req.body?.name, 80);
        const category = cleanText(req.body?.category, 40) || 'Kitchen Specials';
        const description = cleanText(req.body?.description, 240);
        const priceInr = Number(req.body?.priceInr);
        const prepMinutes = Number(req.body?.prepMinutes || 20);
        const rawAllergens = Array.isArray(req.body?.allergens) ? req.body.allergens : [];
        const allergens = rawAllergens
          .map((a: unknown) => cleanText(a, 30))
          .filter((a: string) => ALLOWED_ALLERGENS.has(a));
        const rawTags = Array.isArray(req.body?.dietaryTags) ? req.body.dietaryTags : [];
        const dietaryTags = rawTags.map((t: unknown) => cleanText(t, 30)).filter(Boolean);

        if (
          !Number.isInteger(kitchenId) ||
          kitchenId <= 0 ||
          !name ||
          !description ||
          !Number.isInteger(priceInr) ||
          priceInr < 40 ||
          priceInr > 5000
        ) {
          res.status(400).json({ error: 'Valid dish name, description, and INR price (40-5000) are required.' });
          return;
        }

        const kitchenName = await store.getKitchenNameById(kitchenId);
        if (!kitchenName) {
          res.status(404).json({ error: 'Kitchen not found.' });
          return;
        }
        if (!(await canAccessKitchen(req.authUser!, kitchenName))) {
          res.status(403).json({ error: 'You can only publish dishes for your assigned kitchen.' });
          return;
        }

        const rawImageUrl = cleanText(req.body?.imageUrl, 300);
        const imageUrl =
          rawImageUrl && (/^https?:\/\//i.test(rawImageUrl) || rawImageUrl.startsWith('/src/assets/'))
            ? rawImageUrl
            : undefined;

        const menuItem = await store.addMenuItem(kitchenId, {
          name,
          category,
          description,
          priceInr,
          allergens,
          dietaryTags,
          prepMinutes: Number.isInteger(prepMinutes) && prepMinutes >= 5 && prepMinutes <= 90 ? prepMinutes : 20,
          imageUrl,
        });

        if (!menuItem) {
          res.status(404).json({ error: 'Kitchen not found.' });
          return;
        }
        res.status(201).json({ menuItem });
      } catch (err) {
        console.error('Add menu item error:', err);
        res.status(500).json({ error: 'Failed to add menu item.' });
      }
    }
  );

  app.patch(
    '/api/menu-items/:id/edit',
    requireRole(['kitchen_staff', 'admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const itemId = Number(req.params.id);
        const name = cleanText(req.body?.name, 80);
        const category = cleanText(req.body?.category, 40) || 'Chef Specials';
        const description = cleanText(req.body?.description, 240);
        const priceInr = Number(req.body?.priceInr);
        const prepMinutes = Number(req.body?.prepMinutes || 20);
        const isAvailable = Boolean(req.body?.isAvailable);
        const rawAllergens = Array.isArray(req.body?.allergens) ? req.body.allergens : [];
        const allergens = rawAllergens
          .map((a: unknown) => cleanText(a, 30))
          .filter((a: string) => ALLOWED_ALLERGENS.has(a));

        if (
          !Number.isInteger(itemId) ||
          itemId <= 0 ||
          !name ||
          !description ||
          !Number.isInteger(priceInr) ||
          priceInr < 40 ||
          priceInr > 5000
        ) {
          res.status(400).json({ error: 'Valid dish name, description, and INR price (40-5000) are required.' });
          return;
        }

        const kitchenName = await store.getMenuItemKitchenName(itemId);
        if (!kitchenName) {
          res.status(404).json({ error: 'Menu item not found.' });
          return;
        }
        if (!(await canAccessKitchen(req.authUser!, kitchenName))) {
          res.status(403).json({ error: 'You can only edit dishes in your assigned kitchen.' });
          return;
        }

        const rawImageUrl = cleanText(req.body?.imageUrl, 300);
        const imageUrl =
          rawImageUrl && (/^https?:\/\//i.test(rawImageUrl) || rawImageUrl.startsWith('/src/assets/'))
            ? rawImageUrl
            : undefined;

        const menuItem = await store.updateMenuItem(itemId, {
          name,
          category,
          description,
          priceInr,
          allergens,
          prepMinutes: Number.isInteger(prepMinutes) && prepMinutes >= 5 && prepMinutes <= 90 ? prepMinutes : 20,
          isAvailable,
          imageUrl,
        });
        if (!menuItem) {
          res.status(404).json({ error: 'Menu item not found.' });
          return;
        }
        res.json({ menuItem });
      } catch (err) {
        console.error('Edit menu item error:', err);
        res.status(500).json({ error: 'Failed to update menu item.' });
      }
    }
  );

  app.delete(
    '/api/menu-items/:id',
    requireRole(['kitchen_staff', 'admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const itemId = Number(req.params.id);
        if (!Number.isInteger(itemId) || itemId <= 0) {
          res.status(400).json({ error: 'Invalid menu item ID.' });
          return;
        }
        const kitchenName = await store.getMenuItemKitchenName(itemId);
        if (!kitchenName) {
          res.status(404).json({ error: 'Menu item not found.' });
          return;
        }
        if (!(await canAccessKitchen(req.authUser!, kitchenName))) {
          res.status(403).json({ error: 'You can only remove dishes from your assigned kitchen.' });
          return;
        }
        const deleted = await store.deleteMenuItem(itemId);
        if (!deleted) {
          res.status(404).json({ error: 'Menu item not found.' });
          return;
        }
        res.json({ ok: true });
      } catch (err) {
        console.error('Delete menu item error:', err);
        res.status(500).json({ error: 'Failed to remove menu item.' });
      }
    }
  );

  app.patch(
    '/api/menu-items/:id',
    requireRole(['kitchen_staff', 'admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const itemId = Number(req.params.id);
        const isAvailable = Boolean(req.body?.isAvailable);
        if (!Number.isInteger(itemId) || itemId <= 0) {
          res.status(400).json({ error: 'Invalid menu item ID.' });
          return;
        }
        const kitchenName = await store.getMenuItemKitchenName(itemId);
        if (!kitchenName) {
          res.status(404).json({ error: 'Menu item not found.' });
          return;
        }
        if (!(await canAccessKitchen(req.authUser!, kitchenName))) {
          res.status(403).json({ error: 'You can only toggle dishes in your assigned kitchen.' });
          return;
        }
        const menuItem = await store.toggleMenuItemAvailability(itemId, isAvailable);
        if (!menuItem) {
          res.status(404).json({ error: 'Menu item not found.' });
          return;
        }
        res.json({ menuItem });
      } catch (err) {
        console.error('Toggle menu item error:', err);
        res.status(500).json({ error: 'Failed to update menu item.' });
      }
    }
  );

  app.post('/api/admin/kitchens', requireRole(['admin']), async (req: Request, res: Response) => {
    try {
      const name = cleanText(req.body?.name, 80);
      const locality = cleanText(req.body?.locality, 60);
      const pinCode = cleanText(req.body?.pinCode, 6);
      const cuisine = cleanText(req.body?.cuisine, 80);
      const description = cleanText(req.body?.description, 240);
      const prepMinutes = Number(req.body?.prepMinutes || 25);

      if (!name || !locality || !BENGALURU_PIN_RE.test(pinCode) || !cuisine || !description) {
        res
          .status(400)
          .json({ error: 'Kitchen name, locality, Bengaluru PIN (560xxx), cuisine, and description are required.' });
        return;
      }

      const kitchen = await store.onboardKitchen({
        name,
        locality,
        pinCode,
        cuisine,
        description,
        prepMinutes: Number.isInteger(prepMinutes) && prepMinutes >= 10 && prepMinutes <= 90 ? prepMinutes : 25,
      });

      res.status(201).json({ kitchen });
    } catch (err) {
      console.error('Onboard kitchen error:', err);
      res.status(500).json({ error: 'Failed to onboard partner kitchen.' });
    }
  });

  app.patch('/api/admin/kitchens/:id', requireRole(['admin']), async (req: Request, res: Response) => {
    try {
      const kitchenId = Number(req.params.id);
      const name = cleanText(req.body?.name, 80);
      const locality = cleanText(req.body?.locality, 60);
      const pinCode = cleanText(req.body?.pinCode, 6);
      const cuisine = cleanText(req.body?.cuisine, 80);
      const description = cleanText(req.body?.description, 240);
      const prepMinutes = Number(req.body?.prepMinutes || 25);
      const capacityStatus = (cleanText(req.body?.capacityStatus, 20) || 'open') as CapacityStatus;

      if (
        !Number.isInteger(kitchenId) ||
        kitchenId <= 0 ||
        !name ||
        !locality ||
        !BENGALURU_PIN_RE.test(pinCode) ||
        !cuisine ||
        !description ||
        !ALLOWED_CAPACITIES.has(capacityStatus)
      ) {
        res.status(400).json({ error: 'Please provide valid kitchen details and Bengaluru PIN (560xxx).' });
        return;
      }

      const kitchen = await store.updateKitchen(kitchenId, {
        name,
        locality,
        pinCode,
        cuisine,
        description,
        prepMinutes: Number.isInteger(prepMinutes) && prepMinutes >= 10 && prepMinutes <= 90 ? prepMinutes : 25,
        capacityStatus,
      });

      if (!kitchen) {
        res.status(404).json({ error: 'Kitchen not found.' });
        return;
      }
      res.json({ kitchen });
    } catch (err) {
      console.error('Update kitchen error:', err);
      res.status(500).json({ error: 'Failed to update partner kitchen.' });
    }
  });

  app.patch('/api/admin/accounts/:id', requireRole(['admin']), async (req: Request, res: Response) => {
    try {
      const accountId = Number(req.params.id);
      const role = cleanText(req.body?.role, 24) as AccountRole;
      const status = cleanText(req.body?.status, 24) as AccountStatus;
      const assignedKitchenName = cleanText(req.body?.assignedKitchenName, 80) || null;

      if (
        !Number.isInteger(accountId) ||
        accountId <= 0 ||
        !ALLOWED_ROLES.has(role) ||
        !ALLOWED_ACCOUNT_STATUSES.has(status)
      ) {
        res.status(400).json({ error: 'Invalid account ID, role, or status.' });
        return;
      }

      const account = await store.updateAccount(accountId, {
        role,
        status,
        assignedKitchenName: role === 'kitchen_staff' ? assignedKitchenName : null,
      });
      if (!account) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }
      res.json({ account });
    } catch (err) {
      console.error('Update account error:', err);
      res.status(500).json({ error: 'Failed to update account.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    app.get('*', async (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      try {
        const template = await fs.promises.readFile(path.resolve(process.cwd(), 'index.html'), 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Savora FDMS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
