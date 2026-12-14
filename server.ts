import express from 'express';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { and, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  adminActivityLogs,
  adminCredentials,
  categories,
  coupons,
  customerAddresses,
  expenses,
  loyaltyTransactions,
  orderItems,
  orders,
  posSaleItems,
  posSales,
  productBatches,
  productReviews,
  products,
  purchaseOrderItems,
  purchaseOrders,
  returns,
  staffInvites,
  stockMovements,
  storeSettings,
  suppliers,
  uploadedImages,
  users,
  wishlists,
} from './src/db/schema.ts';
import { ensureSeeded } from './src/db/seed.ts';
import { getOrCreateUser, isStaffRole } from './src/db/users.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { optionalAuth, requireAuth, type AuthRequest } from './src/middleware/auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.set('trust proxy', 1);
app.use(express.json({ limit: '5mb' }));

const ADMIN_SESSION_SECRET =
  process.env['ADMIN_SESSION_SECRET'] || crypto.randomBytes(32).toString('hex');

function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

function verifyPasswordScrypt(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

interface AdminTokenPayload {
  uid: string;
  username: string;
  email: string;
  name: string;
  role: string;
  exp: number;
}

function signAdminToken(payload: Omit<AdminTokenPayload, 'exp'>): string {
  const full: AdminTokenPayload = {
    ...payload,
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  const body = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto.createHmac('sha256', ADMIN_SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyAdminToken(token: string): AdminTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', ADMIN_SESSION_SECRET)
    .update(body)
    .digest('base64url');
  if (!timingSafeTextEqual(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as AdminTokenPayload;
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    if (!isStaffRole(parsed.role)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function validateImageMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function sanitizeImageUrl(raw: unknown): string {
  const val = String(raw ?? '').trim();
  if (!val) return '';
  if (val.startsWith('/') && !val.startsWith('//')) return val;
  if (/^https?:\/\//i.test(val)) return val;
  return '';
}

function generateOrderNumber(prefix: string): string {
  const now = new Date();
  const ymd = now.toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${ymd}-${rand}`;
}

function parsePositiveInt(val: unknown, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.round(n);
}

async function logAdminActivity(
  actor: { uid: string; email: string; role: string },
  action: string,
  entityType: string,
  entityId: string,
  details: string,
) {
  try {
    await db.insert(adminActivityLogs).values({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action,
      entityType,
      entityId,
      details,
    });
  } catch (err) {
    console.error('Failed to log admin activity:', err);
  }
}

const requireStaff = (allowedRoles?: string[]) => {
  return async (req: AuthRequest, res: express.Response, next: express.NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Unauthorized: Missing token' });
      return;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'Unauthorized: Empty token' });
      return;
    }

    const adminPayload = verifyAdminToken(token);
    if (adminPayload) {
      if (
        allowedRoles &&
        allowedRoles.length > 0 &&
        adminPayload.role !== 'super_admin' &&
        adminPayload.role !== 'admin' &&
        !allowedRoles.includes(adminPayload.role)
      ) {
        res.status(403).json({
          error: `Access denied for role "${adminPayload.role}".`,
        });
        return;
      }
      req.dbUser = {
        id: 0,
        uid: adminPayload.uid,
        email: adminPayload.email || `${adminPayload.username}@saarasupermart.local`,
        name: adminPayload.name,
        phone: '',
        role: adminPayload.role,
        isActive: true,
        loyaltyPoints: 0,
      };
      next();
      return;
    }

    try {
      const decoded = await adminAuth.verifyIdToken(token);
      req.user = decoded;
      const uid = decoded.uid;
      const email = decoded.email ?? '';
      const name = (decoded.name as string | undefined) ?? '';
      const dbUser = await getOrCreateUser(uid, email, name);
      if (!dbUser || !dbUser.isActive || !isStaffRole(dbUser.role)) {
        res.status(403).json({
          error: 'Access denied. Administrator or staff authorization required.',
        });
        return;
      }
      if (
        allowedRoles &&
        allowedRoles.length > 0 &&
        dbUser.role !== 'super_admin' &&
        dbUser.role !== 'admin' &&
        !allowedRoles.includes(dbUser.role)
      ) {
        res.status(403).json({
          error: `Access denied for role "${dbUser.role}".`,
        });
        return;
      }
      req.dbUser = dbUser;
      next();
    } catch (error) {
      console.error('Staff authorization check failed:', error);
      res.status(401).json({ error: 'Unauthorized: Invalid or expired session token.' });
    }
  };
};

// ============================================================================
// ADMIN USERNAME / PASSWORD AUTHENTICATION & IMAGE STORAGE
// ============================================================================

app.get('/api/admin/auth/status', async (_req, res) => {
  try {
    const envPasswordSet = Boolean(process.env['ADMIN_PASSWORD']?.trim());
    const credCountRows = await db.select({ value: count() }).from(adminCredentials);
    const hasDbCreds = Number(credCountRows[0]?.value ?? 0) > 0;
    res.json({
      needsFirstRunSetup: !envPasswordSet && !hasDbCreds,
      envConfigured: envPasswordSet,
    });
  } catch (error) {
    console.error('Admin auth status failed:', error);
    res.status(500).json({ error: 'Unable to check admin authentication status.' });
  }
});

app.post('/api/admin/auth/setup', async (req, res) => {
  try {
    const envPassword = process.env['ADMIN_PASSWORD']?.trim();
    if (envPassword) {
      res.status(409).json({
        error: 'Admin credentials are managed via environment configuration.',
      });
      return;
    }

    const username = String(req.body?.username ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const name = String(req.body?.name ?? 'Store Super Admin').trim() || 'Store Super Admin';

    if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
      res.status(400).json({
        error: 'Username must be 3–32 characters (letters, numbers, dot, underscore, or hyphen).',
      });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }

    const created = await db.transaction(async (tx) => {
      const existing = await tx.select({ value: count() }).from(adminCredentials);
      if (Number(existing[0]?.value ?? 0) > 0) {
        throw new Error('LOCKED');
      }
      const { hash, salt } = hashPassword(password);
      const [row] = await tx
        .insert(adminCredentials)
        .values({
          username,
          passwordHash: hash,
          salt,
          role: 'super_admin',
          name,
          email: `${username}@saarasupermart.local`,
          isActive: true,
        })
        .returning();
      return row;
    });

    const token = signAdminToken({
      uid: `admin:${created.username}`,
      username: created.username,
      email: created.email,
      name: created.name,
      role: created.role,
    });

    res.status(201).json({
      token,
      user: {
        id: created.id,
        uid: `admin:${created.username}`,
        email: created.email,
        name: created.name,
        role: created.role,
        isActive: true,
        loyaltyPoints: 0,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'LOCKED') {
      res.status(409).json({
        error: 'First-run admin account has already been claimed. Please sign in.',
      });
      return;
    }
    console.error('Admin setup failed:', error);
    res.status(500).json({ error: 'Failed to create initial admin account.' });
  }
});

app.post('/api/admin/auth/login', async (req, res) => {
  try {
    const username = String(req.body?.username ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    if (!username || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const envPassword = process.env['ADMIN_PASSWORD']?.trim();
    const envUsername = (process.env['ADMIN_USERNAME']?.trim() || 'admin').toLowerCase();

    if (envPassword) {
      if (timingSafeTextEqual(username, envUsername) && timingSafeTextEqual(password, envPassword)) {
        const token = signAdminToken({
          uid: `env:${envUsername}`,
          username: envUsername,
          email: `${envUsername}@saarasupermart.local`,
          name: 'Store Administrator',
          role: 'super_admin',
        });
        res.json({
          token,
          user: {
            id: 0,
            uid: `env:${envUsername}`,
            email: `${envUsername}@saarasupermart.local`,
            name: 'Store Administrator',
            role: 'super_admin',
            isActive: true,
            loyaltyPoints: 0,
          },
        });
        return;
      }
      // Also allow staff accounts stored in adminCredentials if they exist
    }

    const rows = await db
      .select()
      .from(adminCredentials)
      .where(eq(adminCredentials.username, username))
      .limit(1);
    const cred = rows[0];
    if (!cred || !cred.isActive || !verifyPasswordScrypt(password, cred.salt, cred.passwordHash)) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    const token = signAdminToken({
      uid: `admin:${cred.username}`,
      username: cred.username,
      email: cred.email || `${cred.username}@saarasupermart.local`,
      name: cred.name,
      role: cred.role,
    });

    res.json({
      token,
      user: {
        id: cred.id,
        uid: `admin:${cred.username}`,
        email: cred.email || `${cred.username}@saarasupermart.local`,
        name: cred.name,
        role: cred.role,
        isActive: true,
        loyaltyPoints: 0,
      },
    });
  } catch (error) {
    console.error('Admin login failed:', error);
    res.status(500).json({ error: 'Login verification failed.' });
  }
});

app.get('/api/images/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(404).end();
      return;
    }
    const rows = await db.select().from(uploadedImages).where(eq(uploadedImages.id, id)).limit(1);
    const img = rows[0];
    if (!img) {
      res.status(404).end();
      return;
    }
    const buf = Buffer.from(img.dataBase64, 'base64');
    res.setHeader('Content-Type', img.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(buf);
  } catch (error) {
    console.error('Serve uploaded image failed:', error);
    res.status(500).end();
  }
});

app.post(
  '/api/admin/upload-image',
  requireStaff(['store_manager', 'inventory_staff']),
  async (req: AuthRequest, res) => {
    try {
      const filename = String(req.body?.filename ?? 'product.jpg')
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 80);
      const dataUrl = String(req.body?.dataUrl ?? '');
      const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
      if (!match) {
        res.status(400).json({
          error: 'Invalid image format. Upload a JPEG, PNG, or WebP image file.',
        });
        return;
      }

      const mimeType = match[1];
      const base64Data = match[2];
      const buf = Buffer.from(base64Data, 'base64');

      if (buf.length === 0 || buf.length > 2 * 1024 * 1024) {
        res.status(400).json({ error: 'Image size must be between 1 byte and 2 MB.' });
        return;
      }

      if (!validateImageMagicBytes(buf, mimeType)) {
        res.status(400).json({ error: 'Uploaded file contents do not match a valid image.' });
        return;
      }

      const [saved] = await db
        .insert(uploadedImages)
        .values({
          filename,
          mimeType,
          dataBase64: base64Data,
          sizeBytes: buf.length,
          uploadedByUid: req.dbUser!.uid,
        })
        .returning();

      const imageUrl = `/api/images/${saved.id}`;
      await logAdminActivity(
        req.dbUser!,
        'UPLOAD_IMAGE',
        'product_image',
        String(saved.id),
        `Uploaded ${filename} (${Math.round(buf.length / 1024)} KB)`,
      );

      res.status(201).json({ id: saved.id, imageUrl });
    } catch (error) {
      console.error('Upload product image failed:', error);
      res.status(500).json({ error: 'Failed to store uploaded product image.' });
    }
  },
);

// ============================================================================
// PUBLIC STOREFRONT API
// ============================================================================

app.get('/api/store/bootstrap', async (_req, res) => {
  try {
    await ensureSeeded();
    const [settingsRows, catRows, prodRows, reviewRows, couponRows] = await Promise.all([
      db.select().from(storeSettings).limit(1),
      db.select().from(categories).where(eq(categories.isActive, true)).orderBy(categories.displayOrder),
      db.select().from(products).where(eq(products.isActive, true)).orderBy(products.id),
      db.select().from(productReviews).where(eq(productReviews.isApproved, true)),
      db.select().from(coupons).where(eq(coupons.isActive, true)),
    ]);

    const ratingMap = new Map<number, { sum: number; count: number }>();
    for (const r of reviewRows) {
      const prev = ratingMap.get(r.productId) ?? { sum: 0, count: 0 };
      ratingMap.set(r.productId, { sum: prev.sum + r.rating, count: prev.count + 1 });
    }

    const enrichedProducts = prodRows.map((p) => {
      const stats = ratingMap.get(p.id);
      return {
        ...p,
        avgRating: stats ? Number((stats.sum / stats.count).toFixed(1)) : 0,
        reviewCount: stats ? stats.count : 0,
      };
    });

    res.json({
      settings: settingsRows[0] ?? null,
      categories: catRows,
      products: enrichedProducts,
      coupons: couponRows.map((c) => ({
        code: c.code,
        description: c.description,
        discountType: c.discountType,
        discountValue: c.discountValue,
        minOrderPaise: c.minOrderPaise,
      })),
    });
  } catch (error) {
    console.error('Store bootstrap failed:', error);
    res.status(500).json({ error: 'Unable to load storefront catalog.' });
  }
});

app.get('/api/products/:id/details', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }

    const prodRows = await db.select().from(products).where(eq(products.id, id)).limit(1);
    const product = prodRows[0];
    if (!product || !product.isActive) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const [reviews, related] = await Promise.all([
      db
        .select()
        .from(productReviews)
        .where(and(eq(productReviews.productId, id), eq(productReviews.isApproved, true)))
        .orderBy(desc(productReviews.createdAt)),
      db
        .select()
        .from(products)
        .where(and(eq(products.categoryId, product.categoryId), eq(products.isActive, true)))
        .limit(5),
    ]);

    res.json({
      product,
      reviews,
      relatedProducts: related.filter((r) => r.id !== product.id).slice(0, 4),
    });
  } catch (error) {
    console.error('Product details query failed:', error);
    res.status(500).json({ error: 'Failed to load product details.' });
  }
});

app.post('/api/coupons/validate', async (req, res) => {
  try {
    const code = String(req.body?.code ?? '').trim().toUpperCase();
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!code) {
      res.status(400).json({ error: 'Enter a coupon code.' });
      return;
    }

    const couponRows = await db.select().from(coupons).where(eq(coupons.code, code)).limit(1);
    const coupon = couponRows[0];
    if (!coupon || !coupon.isActive) {
      res.status(404).json({ error: 'Invalid or inactive coupon code.' });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    if (coupon.expiresAt && coupon.expiresAt < today) {
      res.status(400).json({ error: 'This coupon has expired.' });
      return;
    }
    if (coupon.usageLimit > 0 && coupon.usedCount >= coupon.usageLimit) {
      res.status(400).json({ error: 'Coupon usage limit reached.' });
      return;
    }

    const productIds = items
      .map((i: { productId: unknown }) => Number(i.productId))
      .filter((id: number) => Number.isInteger(id) && id > 0);

    if (productIds.length === 0) {
      res.status(400).json({ error: 'Cart is empty.' });
      return;
    }

    const dbProducts = await db
      .select()
      .from(products)
      .where(inArray(products.id, productIds));
    const prodMap = new Map(dbProducts.map((p) => [p.id, p]));

    let subtotalPaise = 0;
    for (const item of items) {
      const p = prodMap.get(Number(item.productId));
      const qty = Math.max(1, Math.min(99, parsePositiveInt(item.qty, 1)));
      if (p && p.isActive) {
        subtotalPaise += p.pricePaise * qty;
      }
    }

    if (subtotalPaise < coupon.minOrderPaise) {
      res.status(400).json({
        error: `Minimum order ₹${(coupon.minOrderPaise / 100).toFixed(0)} required for ${coupon.code}.`,
      });
      return;
    }

    let discountPaise =
      coupon.discountType === 'percent'
        ? Math.round((subtotalPaise * coupon.discountValue) / 100)
        : coupon.discountValue;

    if (coupon.maxDiscountPaise > 0) {
      discountPaise = Math.min(discountPaise, coupon.maxDiscountPaise);
    }
    discountPaise = Math.min(discountPaise, subtotalPaise);

    res.json({
      valid: true,
      code: coupon.code,
      description: coupon.description,
      discountPaise,
    });
  } catch (error) {
    console.error('Coupon validation error:', error);
    res.status(500).json({ error: 'Could not validate coupon.' });
  }
});

app.post('/api/orders', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const body = req.body ?? {};
    const customerName = String(body.customerName ?? '').trim();
    const customerPhone = String(body.customerPhone ?? '').trim();
    const customerEmail = String(body.customerEmail ?? '').trim();
    const deliveryType = body.deliveryType === 'pickup' ? 'pickup' : 'delivery';
    const deliveryAddress = String(body.deliveryAddress ?? '').trim();
    const deliveryNotes = String(body.deliveryNotes ?? '').trim();
    const paymentMethod =
      body.paymentMethod === 'upi_on_delivery' || body.paymentMethod === 'store_pickup_pay'
        ? body.paymentMethod
        : 'cod';
    const couponCode = String(body.couponCode ?? '').trim().toUpperCase();
    const redeemPointsRequested = parsePositiveInt(body.redeemPoints, 0);
    const rawItems = Array.isArray(body.items) ? body.items : [];

    if (!customerName || customerName.length < 2) {
      res.status(400).json({ error: 'Please provide a valid customer name.' });
      return;
    }
    if (!/^[+\d\s-]{8,16}$/.test(customerPhone)) {
      res.status(400).json({ error: 'Please provide a valid phone number.' });
      return;
    }
    if (deliveryType === 'delivery' && deliveryAddress.length < 8) {
      res.status(400).json({ error: 'Please provide a complete delivery address.' });
      return;
    }
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'Your cart is empty.' });
      return;
    }

    // Merge duplicate product lines safely
    const qtyByProduct = new Map<number, number>();
    for (const item of rawItems) {
      const pid = Number(item?.productId);
      const qty = Number(item?.qty);
      if (!Number.isInteger(pid) || pid <= 0 || !Number.isInteger(qty) || qty <= 0 || qty > 100) {
        res.status(400).json({ error: 'Invalid cart item quantity.' });
        return;
      }
      qtyByProduct.set(pid, (qtyByProduct.get(pid) ?? 0) + qty);
    }

    let signedInDbUser: Awaited<ReturnType<typeof getOrCreateUser>> | null = null;
    if (req.user) {
      signedInDbUser = await getOrCreateUser(
        req.user.uid,
        req.user.email ?? customerEmail,
        (req.user.name as string | undefined) ?? customerName,
      );
    }

    const result = await db.transaction(async (tx) => {
      const settingsRows = await tx.select().from(storeSettings).limit(1);
      const settings = settingsRows[0];
      const freeThreshold = settings?.freeDeliveryThresholdPaise ?? 50000;
      const standardFee = settings?.deliveryFeePaise ?? 4000;
      const gstEnabled = settings?.gstEnabled ?? true;
      const loyaltyRate = settings?.loyaltyEarnRatePercent ?? 2;

      const productIds = Array.from(qtyByProduct.keys());
      const dbProducts = await tx
        .select()
        .from(products)
        .where(inArray(products.id, productIds));

      if (dbProducts.length !== productIds.length) {
        throw new Error('CLIENT_ERR:One or more selected products are no longer available.');
      }

      const prodMap = new Map(dbProducts.map((p) => [p.id, p]));
      let subtotalPaise = 0;
      let gstTotalPaise = 0;

      const preparedItems: Array<{
        productId: number;
        productName: string;
        sku: string;
        unit: string;
        qty: number;
        unitPricePaise: number;
        costPaise: number;
        gstRatePercent: number;
        taxPaise: number;
        lineTotalPaise: number;
        prevQty: number;
      }> = [];

      for (const [productId, qty] of qtyByProduct.entries()) {
        const prod = prodMap.get(productId)!;
        if (!prod.isActive) {
          throw new Error(`CLIENT_ERR:${prod.name} is currently unavailable.`);
        }

        // Atomic stock deduction guard inside PostgreSQL transaction
        const updatedRows = await tx
          .update(products)
          .set({
            stockQty: sql`${products.stockQty} - ${qty}`,
            updatedAt: new Date(),
          })
          .where(and(eq(products.id, productId), sql`${products.stockQty} >= ${qty}`))
          .returning();

        if (!updatedRows[0]) {
          throw new Error(
            `CLIENT_ERR:Insufficient stock for ${prod.name}. Available: ${prod.stockQty}.`,
          );
        }

        const lineTotalPaise = prod.pricePaise * qty;
        // Inclusive GST component breakdown when GST is enabled
        const taxPaise = gstEnabled && prod.gstRatePercent > 0
          ? Math.round(
              lineTotalPaise - lineTotalPaise / (1 + prod.gstRatePercent / 100),
            )
          : 0;

        subtotalPaise += lineTotalPaise;
        gstTotalPaise += taxPaise;

        preparedItems.push({
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          unit: prod.unit,
          qty,
          unitPricePaise: prod.pricePaise,
          costPaise: prod.costPaise,
          gstRatePercent: prod.gstRatePercent,
          taxPaise,
          lineTotalPaise,
          prevQty: prod.stockQty,
        });
      }

      let discountPaise = 0;
      let appliedCoupon = '';
      if (couponCode) {
        const couponRows = await tx
          .select()
          .from(coupons)
          .where(eq(coupons.code, couponCode))
          .limit(1);
        const c = couponRows[0];
        const today = new Date().toISOString().slice(0, 10);
        if (
          !c ||
          !c.isActive ||
          (c.expiresAt && c.expiresAt < today) ||
          (c.usageLimit > 0 && c.usedCount >= c.usageLimit) ||
          subtotalPaise < c.minOrderPaise
        ) {
          throw new Error('CLIENT_ERR:Coupon is invalid or does not meet minimum order requirements.');
        }
        discountPaise =
          c.discountType === 'percent'
            ? Math.round((subtotalPaise * c.discountValue) / 100)
            : c.discountValue;
        if (c.maxDiscountPaise > 0) {
          discountPaise = Math.min(discountPaise, c.maxDiscountPaise);
        }
        discountPaise = Math.min(discountPaise, subtotalPaise);
        appliedCoupon = c.code;

        await tx
          .update(coupons)
          .set({ usedCount: sql`${coupons.usedCount} + 1` })
          .where(eq(coupons.id, c.id));
      }

      let loyaltyRedeemedPoints = 0;
      let loyaltyDiscountPaise = 0;
      if (signedInDbUser && redeemPointsRequested > 0) {
        const usablePoints = Math.min(redeemPointsRequested, signedInDbUser.loyaltyPoints);
        // 1 point = ₹1 (100 paise)
        const maxRedeemableByTotal = Math.floor(Math.max(0, subtotalPaise - discountPaise) / 100);
        loyaltyRedeemedPoints = Math.min(usablePoints, maxRedeemableByTotal);
        loyaltyDiscountPaise = loyaltyRedeemedPoints * 100;
      }

      const netAfterDiscount = Math.max(0, subtotalPaise - discountPaise - loyaltyDiscountPaise);
      const deliveryChargePaise =
        deliveryType === 'pickup' || netAfterDiscount >= freeThreshold ? 0 : standardFee;
      const totalPaise = netAfterDiscount + deliveryChargePaise;

      const orderNumber = generateOrderNumber('SSM');

      const [createdOrder] = await tx
        .insert(orders)
        .values({
          orderNumber,
          userId: signedInDbUser?.id ?? null,
          customerName,
          customerPhone,
          customerEmail: customerEmail || signedInDbUser?.email || '',
          deliveryType,
          deliveryAddress: deliveryType === 'pickup' ? 'Store Pickup — Saara Super Mart' : deliveryAddress,
          deliveryNotes,
          paymentMethod,
          paymentStatus: 'pending',
          status: 'pending',
          subtotalPaise,
          discountPaise,
          deliveryChargePaise,
          gstTotalPaise,
          loyaltyRedeemedPoints,
          loyaltyDiscountPaise,
          totalPaise,
          couponCode: appliedCoupon,
        })
        .returning();

      await tx.insert(orderItems).values(
        preparedItems.map((item) => ({
          orderId: createdOrder.id,
          productId: item.productId,
          productName: item.productName,
          sku: item.sku,
          unit: item.unit,
          qty: item.qty,
          unitPricePaise: item.unitPricePaise,
          costPaise: item.costPaise,
          gstRatePercent: item.gstRatePercent,
          taxPaise: item.taxPaise,
          lineTotalPaise: item.lineTotalPaise,
        })),
      );

      await tx.insert(stockMovements).values(
        preparedItems.map((item) => ({
          productId: item.productId,
          changeQty: -item.qty,
          previousQty: item.prevQty,
          newQty: item.prevQty - item.qty,
          reason: 'order_placed',
          referenceId: orderNumber,
          notes: `Online order by ${customerName}`,
          performedByUid: signedInDbUser?.uid ?? 'guest',
        })),
      );

      if (signedInDbUser) {
        const earnedPoints = Math.floor((totalPaise / 100) * (loyaltyRate / 100));
        const netPointsDelta = earnedPoints - loyaltyRedeemedPoints;

        if (loyaltyRedeemedPoints > 0) {
          await tx.insert(loyaltyTransactions).values({
            userId: signedInDbUser.id,
            pointsDelta: -loyaltyRedeemedPoints,
            reason: `Redeemed on order ${orderNumber}`,
            referenceId: orderNumber,
          });
        }
        if (earnedPoints > 0) {
          await tx.insert(loyaltyTransactions).values({
            userId: signedInDbUser.id,
            pointsDelta: earnedPoints,
            reason: `Earned on order ${orderNumber}`,
            referenceId: orderNumber,
          });
        }
        if (netPointsDelta !== 0) {
          await tx
            .update(users)
            .set({ loyaltyPoints: sql`${users.loyaltyPoints} + ${netPointsDelta}` })
            .where(eq(users.id, signedInDbUser.id));
        }
      }

      return {
        order: createdOrder,
        items: preparedItems,
      };
    });

    res.status(201).json(result);
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (msg.startsWith('CLIENT_ERR:')) {
      res.status(400).json({ error: msg.replace('CLIENT_ERR:', '') });
      return;
    }
    console.error('Order creation failed:', error);
    res.status(500).json({ error: 'Unable to place order. Please try again.' });
  }
});

app.get('/api/orders/track/:orderNumber', async (req, res) => {
  try {
    const orderNumber = String(req.params.orderNumber ?? '').trim().toUpperCase();
    const phoneSuffix = String(req.query.phone ?? '').replace(/\D/g, '').slice(-4);

    if (!orderNumber) {
      res.status(400).json({ error: 'Order number is required.' });
      return;
    }

    const orderRows = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, orderNumber))
      .limit(1);
    const order = orderRows[0];
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const orderPhoneDigits = order.customerPhone.replace(/\D/g, '');
    if (phoneSuffix && !orderPhoneDigits.endsWith(phoneSuffix)) {
      res.status(403).json({ error: 'Phone verification does not match this order.' });
      return;
    }

    const items = await db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id));

    res.json({
      order: {
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        deliveryType: order.deliveryType,
        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus,
        subtotalPaise: order.subtotalPaise,
        discountPaise: order.discountPaise,
        deliveryChargePaise: order.deliveryChargePaise,
        gstTotalPaise: order.gstTotalPaise,
        totalPaise: order.totalPaise,
        createdAt: order.createdAt,
        customerFirstName: order.customerName.split(' ')[0],
      },
      items,
    });
  } catch (error) {
    console.error('Order tracking lookup failed:', error);
    res.status(500).json({ error: 'Failed to retrieve order tracking details.' });
  }
});

// ============================================================================
// AUTHENTICATED CUSTOMER API
// ============================================================================

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const name = (req.user!.name as string | undefined) ?? '';
    const dbUser = await getOrCreateUser(uid, email, name);

    const [addresses, myOrders, wishlistRows, loyaltyRows, returnRows] = await Promise.all([
      db
        .select()
        .from(customerAddresses)
        .where(eq(customerAddresses.userId, dbUser.id))
        .orderBy(desc(customerAddresses.isDefault)),
      db
        .select()
        .from(orders)
        .where(eq(orders.userId, dbUser.id))
        .orderBy(desc(orders.createdAt)),
      db.select().from(wishlists).where(eq(wishlists.userId, dbUser.id)),
      db
        .select()
        .from(loyaltyTransactions)
        .where(eq(loyaltyTransactions.userId, dbUser.id))
        .orderBy(desc(loyaltyTransactions.createdAt))
        .limit(30),
      db
        .select()
        .from(returns)
        .where(eq(returns.userId, dbUser.id))
        .orderBy(desc(returns.createdAt)),
    ]);

    const orderIds = myOrders.map((o) => o.id);
    const items = orderIds.length
      ? await db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds))
      : [];

    const itemsByOrder = new Map<number, typeof items>();
    for (const item of items) {
      const list = itemsByOrder.get(item.orderId) ?? [];
      list.push(item);
      itemsByOrder.set(item.orderId, list);
    }

    res.json({
      user: dbUser,
      isStaff: isStaffRole(dbUser.role),
      addresses,
      wishlistProductIds: wishlistRows.map((w) => w.productId),
      loyaltyTransactions: loyaltyRows,
      returns: returnRows,
      orders: myOrders.map((o) => ({
        ...o,
        items: itemsByOrder.get(o.id) ?? [],
      })),
    });
  } catch (error) {
    console.error('Auth profile load failed:', error);
    res.status(500).json({ error: 'Unable to load your account.' });
  }
});

app.put('/api/customer/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getOrCreateUser(req.user!.uid, req.user!.email ?? '');
    const name = String(req.body?.name ?? '').trim();
    const phone = String(req.body?.phone ?? '').trim();
    if (name.length < 2) {
      res.status(400).json({ error: 'Name must be at least 2 characters.' });
      return;
    }
    const [updated] = await db
      .update(users)
      .set({ name, phone })
      .where(eq(users.id, dbUser.id))
      .returning();
    res.json({ user: updated });
  } catch (error) {
    console.error('Update customer profile failed:', error);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

app.post('/api/customer/addresses', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getOrCreateUser(req.user!.uid, req.user!.email ?? '');
    const b = req.body ?? {};
    const label = String(b.label ?? 'Home').trim() || 'Home';
    const recipientName = String(b.recipientName ?? '').trim();
    const phone = String(b.phone ?? '').trim();
    const line1 = String(b.line1 ?? '').trim();
    const line2 = String(b.line2 ?? '').trim();
    const city = String(b.city ?? '').trim();
    const state = String(b.state ?? 'Tamil Nadu').trim();
    const pincode = String(b.pincode ?? '').trim();
    const isDefault = Boolean(b.isDefault);

    if (!recipientName || !phone || !line1 || !city || !/^\d{6}$/.test(pincode)) {
      res.status(400).json({ error: 'Complete address with valid 6-digit PIN code is required.' });
      return;
    }

    if (isDefault) {
      await db
        .update(customerAddresses)
        .set({ isDefault: false })
        .where(eq(customerAddresses.userId, dbUser.id));
    }

    const [created] = await db
      .insert(customerAddresses)
      .values({
        userId: dbUser.id,
        label,
        recipientName,
        phone,
        line1,
        line2,
        city,
        state,
        pincode,
        isDefault,
      })
      .returning();

    res.status(201).json({ address: created });
  } catch (error) {
    console.error('Add address failed:', error);
    res.status(500).json({ error: 'Failed to save delivery address.' });
  }
});

app.delete('/api/customer/addresses/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getOrCreateUser(req.user!.uid, req.user!.email ?? '');
    const id = Number(req.params.id);
    await db
      .delete(customerAddresses)
      .where(and(eq(customerAddresses.id, id), eq(customerAddresses.userId, dbUser.id)));
    res.json({ deleted: true });
  } catch (error) {
    console.error('Delete address failed:', error);
    res.status(500).json({ error: 'Failed to delete address.' });
  }
});

app.post('/api/customer/wishlist/:productId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getOrCreateUser(req.user!.uid, req.user!.email ?? '');
    const productId = Number(req.params.productId);
    if (!Number.isInteger(productId) || productId <= 0) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }

    const existing = await db
      .select()
      .from(wishlists)
      .where(and(eq(wishlists.userId, dbUser.id), eq(wishlists.productId, productId)))
      .limit(1);

    if (existing[0]) {
      await db.delete(wishlists).where(eq(wishlists.id, existing[0].id));
      res.json({ wishlisted: false });
      return;
    }

    await db.insert(wishlists).values({ userId: dbUser.id, productId });
    res.json({ wishlisted: true });
  } catch (error) {
    console.error('Wishlist toggle failed:', error);
    res.status(500).json({ error: 'Failed to update wishlist.' });
  }
});

app.post('/api/customer/reviews', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getOrCreateUser(req.user!.uid, req.user!.email ?? '');
    const productId = Number(req.body?.productId);
    const rating = Number(req.body?.rating);
    const comment = String(req.body?.comment ?? '').trim();

    if (!Number.isInteger(productId) || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      res.status(400).json({ error: 'Rating between 1 and 5 is required.' });
      return;
    }
    if (comment.length < 4 || comment.length > 500) {
      res.status(400).json({ error: 'Review comment must be 4 to 500 characters.' });
      return;
    }

    const [created] = await db
      .insert(productReviews)
      .values({
        productId,
        userId: dbUser.id,
        authorName: dbUser.name || 'Verified Shopper',
        rating,
        comment,
        isApproved: true,
      })
      .returning();

    res.status(201).json({ review: created });
  } catch (error) {
    console.error('Review creation failed:', error);
    res.status(500).json({ error: 'Failed to submit review.' });
  }
});

app.post('/api/customer/orders/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getOrCreateUser(req.user!.uid, req.user!.email ?? '');
    const orderId = Number(req.params.id);

    const updatedOrder = await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.userId, dbUser.id)))
        .limit(1);
      const order = rows[0];
      if (!order) {
        throw new Error('CLIENT_ERR:Order not found.');
      }
      if (order.status !== 'pending' && order.status !== 'confirmed') {
        throw new Error(
          'CLIENT_ERR:Orders already being prepared or out for delivery cannot be cancelled online.',
        );
      }

      const items = await tx
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, order.id));

      for (const item of items) {
        const prodRows = await tx
          .select()
          .from(products)
          .where(eq(products.id, item.productId))
          .limit(1);
        const prevQty = prodRows[0]?.stockQty ?? 0;

        await tx
          .update(products)
          .set({ stockQty: sql`${products.stockQty} + ${item.qty}`, updatedAt: new Date() })
          .where(eq(products.id, item.productId));

        await tx.insert(stockMovements).values({
          productId: item.productId,
          changeQty: item.qty,
          previousQty: prevQty,
          newQty: prevQty + item.qty,
          reason: 'order_cancelled',
          referenceId: order.orderNumber,
          notes: 'Customer cancelled order before dispatch',
          performedByUid: dbUser.uid,
        });
      }

      const [updated] = await tx
        .update(orders)
        .set({ status: 'cancelled', updatedAt: new Date() })
        .where(eq(orders.id, order.id))
        .returning();

      return updated;
    });

    res.json({ order: updatedOrder });
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (msg.startsWith('CLIENT_ERR:')) {
      res.status(400).json({ error: msg.replace('CLIENT_ERR:', '') });
      return;
    }
    console.error('Customer order cancel failed:', error);
    res.status(500).json({ error: 'Unable to cancel order.' });
  }
});

app.post('/api/customer/returns', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getOrCreateUser(req.user!.uid, req.user!.email ?? '');
    const orderId = Number(req.body?.orderId);
    const reason = String(req.body?.reason ?? '').trim();

    if (!Number.isInteger(orderId) || reason.length < 5) {
      res.status(400).json({ error: 'Valid order and return reason are required.' });
      return;
    }

    const orderRows = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.userId, dbUser.id)))
      .limit(1);
    const order = orderRows[0];
    if (!order || order.status !== 'delivered') {
      res.status(400).json({ error: 'Only delivered orders are eligible for a return request.' });
      return;
    }

    const [created] = await db
      .insert(returns)
      .values({
        orderId: order.id,
        userId: dbUser.id,
        reason,
        status: 'requested',
        refundAmountPaise: order.totalPaise,
      })
      .returning();

    res.status(201).json({ returnRequest: created });
  } catch (error) {
    console.error('Return request failed:', error);
    res.status(500).json({ error: 'Failed to submit return request.' });
  }
});

// ============================================================================
// ADMIN & STAFF RBAC API
// ============================================================================

app.get('/api/admin/overview', requireStaff(), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const [
      allCategories,
      allProducts,
      allBatches,
      allOrders,
      allOrderItems,
      allMovements,
      allSuppliers,
      allPOs,
      allPOItems,
      allCoupons,
      allReviews,
      allReturns,
      allExpenses,
      allPosSales,
      allPosItems,
      allUsers,
      allInvites,
      allStaffCredentials,
      allSettings,
      allLogs,
    ] = await Promise.all([
      db.select().from(categories).orderBy(categories.displayOrder),
      db.select().from(products).orderBy(desc(products.id)),
      db.select().from(productBatches).orderBy(productBatches.expiryDate),
      db.select().from(orders).orderBy(desc(orders.createdAt)),
      db.select().from(orderItems),
      db.select().from(stockMovements).orderBy(desc(stockMovements.createdAt)).limit(200),
      db.select().from(suppliers).orderBy(suppliers.name),
      db.select().from(purchaseOrders).orderBy(desc(purchaseOrders.createdAt)),
      db.select().from(purchaseOrderItems),
      db.select().from(coupons).orderBy(desc(coupons.id)),
      db.select().from(productReviews).orderBy(desc(productReviews.createdAt)),
      db.select().from(returns).orderBy(desc(returns.createdAt)),
      db.select().from(expenses).orderBy(desc(expenses.expenseDate)),
      db.select().from(posSales).orderBy(desc(posSales.createdAt)).limit(150),
      db.select().from(posSaleItems),
      db.select().from(users).orderBy(desc(users.createdAt)),
      db.select().from(staffInvites).orderBy(desc(staffInvites.createdAt)),
      db
        .select({
          id: adminCredentials.id,
          username: adminCredentials.username,
          name: adminCredentials.name,
          role: adminCredentials.role,
          isActive: adminCredentials.isActive,
          createdAt: adminCredentials.createdAt,
        })
        .from(adminCredentials)
        .orderBy(desc(adminCredentials.createdAt)),
      db.select().from(storeSettings).limit(1),
      db.select().from(adminActivityLogs).orderBy(desc(adminActivityLogs.createdAt)).limit(150),
    ]);

    const orderItemsMap = new Map<number, typeof allOrderItems>();
    for (const item of allOrderItems) {
      const arr = orderItemsMap.get(item.orderId) ?? [];
      arr.push(item);
      orderItemsMap.set(item.orderId, arr);
    }

    const posItemsMap = new Map<number, typeof allPosItems>();
    for (const item of allPosItems) {
      const arr = posItemsMap.get(item.posSaleId) ?? [];
      arr.push(item);
      posItemsMap.set(item.posSaleId, arr);
    }

    const poItemsMap = new Map<number, typeof allPOItems>();
    for (const item of allPOItems) {
      const arr = poItemsMap.get(item.purchaseOrderId) ?? [];
      arr.push(item);
      poItemsMap.set(item.purchaseOrderId, arr);
    }

    res.json({
      currentUser: req.dbUser,
      categories: allCategories,
      products: allProducts,
      batches: allBatches,
      orders: allOrders.map((o) => ({ ...o, items: orderItemsMap.get(o.id) ?? [] })),
      stockMovements: allMovements,
      suppliers: allSuppliers,
      purchaseOrders: allPOs.map((po) => ({ ...po, items: poItemsMap.get(po.id) ?? [] })),
      coupons: allCoupons,
      reviews: allReviews,
      returns: allReturns,
      expenses: allExpenses,
      posSales: allPosSales.map((s) => ({ ...s, items: posItemsMap.get(s.id) ?? [] })),
      users: allUsers,
      staffInvites: allInvites,
      staffCredentials: allStaffCredentials,
      settings: allSettings[0] ?? null,
      activityLogs: allLogs,
    });
  } catch (error) {
    console.error('Admin overview failed:', error);
    res.status(500).json({ error: 'Failed to load admin dashboard data.' });
  }
});

// --- Products & Categories ---

app.post(
  '/api/admin/categories',
  requireStaff(['store_manager', 'inventory_staff']),
  async (req: AuthRequest, res) => {
    try {
      const name = String(req.body?.name ?? '').trim();
      const description = String(req.body?.description ?? '').trim();
      const imageUrl = sanitizeImageUrl(req.body?.imageUrl);
      const displayOrder = parsePositiveInt(req.body?.displayOrder, 1);

      if (name.length < 2) {
        res.status(400).json({ error: 'Category name is required.' });
        return;
      }

      const [created] = await db
        .insert(categories)
        .values({
          name,
          slug: slugify(name),
          description,
          imageUrl,
          displayOrder,
          isActive: true,
        })
        .returning();

      await logAdminActivity(
        req.dbUser!,
        'CREATE_CATEGORY',
        'category',
        String(created.id),
        `Created category ${created.name}`,
      );
      res.status(201).json({ category: created });
    } catch (error) {
      console.error('Create category failed:', error);
      res.status(400).json({ error: 'Category could not be created (check duplicate name).' });
    }
  },
);

app.put(
  '/api/admin/categories/:id',
  requireStaff(['store_manager', 'inventory_staff']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const name = String(req.body?.name ?? '').trim();
      const description = String(req.body?.description ?? '').trim();
      const isActive = req.body?.isActive !== false;
      const [updated] = await db
        .update(categories)
        .set({ name, description, isActive })
        .where(eq(categories.id, id))
        .returning();
      res.json({ category: updated });
    } catch (error) {
      console.error('Update category failed:', error);
      res.status(500).json({ error: 'Failed to update category.' });
    }
  },
);

app.post(
  '/api/admin/products',
  requireStaff(['store_manager', 'inventory_staff']),
  async (req: AuthRequest, res) => {
    try {
      const b = req.body ?? {};
      const name = String(b.name ?? '').trim();
      const sku = String(b.sku ?? '').trim().toUpperCase();
      const categoryId = Number(b.categoryId);
      const pricePaise = parsePositiveInt(b.pricePaise, 0);
      const mrpPaise = parsePositiveInt(b.mrpPaise, pricePaise);
      const costPaise = parsePositiveInt(b.costPaise, 0);
      const gstRatePercent = parsePositiveInt(b.gstRatePercent, 5);
      const stockQty = parsePositiveInt(b.stockQty, 0);
      const lowStockThreshold = parsePositiveInt(b.lowStockThreshold, 10);

      if (!name || !sku || !Number.isInteger(categoryId) || pricePaise <= 0) {
        res.status(400).json({ error: 'Name, SKU, Category, and positive price are required.' });
        return;
      }

      const dupCheck = await db.select().from(products).where(eq(products.sku, sku)).limit(1);
      if (dupCheck[0]) {
        res.status(409).json({ error: `Duplicate SKU "${sku}" already exists.` });
        return;
      }

      const [created] = await db.transaction(async (tx) => {
        const inserted = await tx
          .insert(products)
          .values({
            categoryId,
            name,
            slug: `${slugify(name)}-${Date.now().toString().slice(-4)}`,
            sku,
            barcode: String(b.barcode ?? '').trim(),
            description: String(b.description ?? '').trim(),
            unit: String(b.unit ?? '1 unit').trim(),
            pricePaise,
            mrpPaise: Math.max(mrpPaise, pricePaise),
            costPaise,
            gstRatePercent,
            hsnCode: String(b.hsnCode ?? '').trim(),
            stockQty,
            lowStockThreshold,
            imageUrl: sanitizeImageUrl(b.imageUrl),
            isFeatured: Boolean(b.isFeatured),
            isBestseller: Boolean(b.isBestseller),
            isActive: b.isActive !== false,
          })
          .returning();

        if (stockQty > 0) {
          await tx.insert(stockMovements).values({
            productId: inserted[0].id,
            changeQty: stockQty,
            previousQty: 0,
            newQty: stockQty,
            reason: 'restock',
            referenceId: `NEW-${sku}`,
            notes: 'Initial product creation stock',
            performedByUid: req.dbUser!.uid,
          });
        }
        return inserted;
      });

      await logAdminActivity(
        req.dbUser!,
        'CREATE_PRODUCT',
        'product',
        String(created.id),
        `Created product ${created.name} (${created.sku})`,
      );
      res.status(201).json({ product: created });
    } catch (error) {
      console.error('Create product failed:', error);
      res.status(500).json({ error: 'Failed to create product.' });
    }
  },
);

app.put(
  '/api/admin/products/:id',
  requireStaff(['store_manager', 'inventory_staff']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const b = req.body ?? {};
      const existingRows = await db.select().from(products).where(eq(products.id, id)).limit(1);
      const existing = existingRows[0];
      if (!existing) {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }

      const [updated] = await db
        .update(products)
        .set({
          categoryId: Number(b.categoryId) || existing.categoryId,
          name: String(b.name ?? existing.name).trim(),
          barcode: String(b.barcode ?? existing.barcode).trim(),
          description: String(b.description ?? existing.description).trim(),
          unit: String(b.unit ?? existing.unit).trim(),
          pricePaise: parsePositiveInt(b.pricePaise, existing.pricePaise),
          mrpPaise: parsePositiveInt(b.mrpPaise, existing.mrpPaise),
          costPaise: parsePositiveInt(b.costPaise, existing.costPaise),
          gstRatePercent: parsePositiveInt(b.gstRatePercent, existing.gstRatePercent),
          hsnCode: String(b.hsnCode ?? existing.hsnCode).trim(),
          lowStockThreshold: parsePositiveInt(b.lowStockThreshold, existing.lowStockThreshold),
          imageUrl:
            b.imageUrl !== undefined ? sanitizeImageUrl(b.imageUrl) : existing.imageUrl,
          isFeatured: typeof b.isFeatured === 'boolean' ? b.isFeatured : existing.isFeatured,
          isBestseller: typeof b.isBestseller === 'boolean' ? b.isBestseller : existing.isBestseller,
          isActive: typeof b.isActive === 'boolean' ? b.isActive : existing.isActive,
          updatedAt: new Date(),
        })
        .where(eq(products.id, id))
        .returning();

      await logAdminActivity(
        req.dbUser!,
        'UPDATE_PRODUCT',
        'product',
        String(id),
        `Updated ${updated.name}`,
      );
      res.json({ product: updated });
    } catch (error) {
      console.error('Update product failed:', error);
      res.status(500).json({ error: 'Failed to update product.' });
    }
  },
);

app.post(
  '/api/admin/products/import-csv',
  requireStaff(['store_manager', 'inventory_staff']),
  async (req: AuthRequest, res) => {
    try {
      const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
      if (rows.length === 0) {
        res.status(400).json({ error: 'No CSV rows supplied.' });
        return;
      }

      const allCats = await db.select().from(categories);
      const defaultCatId = allCats[0]?.id;
      if (!defaultCatId) {
        res.status(400).json({ error: 'Create at least one category first.' });
        return;
      }
      const catByName = new Map(allCats.map((c) => [c.name.toLowerCase(), c.id]));

      let importedCount = 0;
      let skippedCount = 0;
      const errors: string[] = [];

      for (const row of rows) {
        const sku = String(row.sku ?? '').trim().toUpperCase();
        const name = String(row.name ?? '').trim();
        const pricePaise = parsePositiveInt(Math.round(Number(row.price ?? 0) * 100), 0);
        if (!sku || !name || pricePaise <= 0) {
          skippedCount++;
          errors.push(`Skipped invalid row: ${name || sku || 'unnamed'}`);
          continue;
        }
        const existing = await db.select().from(products).where(eq(products.sku, sku)).limit(1);
        if (existing[0]) {
          skippedCount++;
          errors.push(`Duplicate SKU skipped: ${sku}`);
          continue;
        }

        const catId =
          catByName.get(String(row.category ?? '').trim().toLowerCase()) ?? defaultCatId;
        const stockQty = parsePositiveInt(row.stockQty, 0);

        const [inserted] = await db
          .insert(products)
          .values({
            categoryId: catId,
            name,
            slug: `${slugify(name)}-${Date.now().toString().slice(-4)}-${importedCount}`,
            sku,
            barcode: String(row.barcode ?? '').trim(),
            unit: String(row.unit ?? '1 unit').trim(),
            pricePaise,
            mrpPaise: parsePositiveInt(Math.round(Number(row.mrp ?? row.price ?? 0) * 100), pricePaise),
            costPaise: parsePositiveInt(Math.round(Number(row.cost ?? 0) * 100), 0),
            gstRatePercent: parsePositiveInt(row.gstRatePercent, 5),
            stockQty,
            lowStockThreshold: parsePositiveInt(row.lowStockThreshold, 10),
            isActive: true,
          })
          .returning();

        if (stockQty > 0) {
          await db.insert(stockMovements).values({
            productId: inserted.id,
            changeQty: stockQty,
            previousQty: 0,
            newQty: stockQty,
            reason: 'restock',
            referenceId: `CSV-${sku}`,
            notes: 'Imported via CSV',
            performedByUid: req.dbUser!.uid,
          });
        }
        importedCount++;
      }

      await logAdminActivity(
        req.dbUser!,
        'CSV_IMPORT',
        'product',
        'bulk',
        `Imported ${importedCount} products, skipped ${skippedCount}`,
      );

      res.json({ importedCount, skippedCount, errors });
    } catch (error) {
      console.error('CSV import failed:', error);
      res.status(500).json({ error: 'CSV import failed.' });
    }
  },
);

// --- Inventory & Batches ---

app.post(
  '/api/admin/inventory/adjust',
  requireStaff(['store_manager', 'inventory_staff']),
  async (req: AuthRequest, res) => {
    try {
      const productId = Number(req.body?.productId);
      const changeQty = Number(req.body?.changeQty);
      const reason = String(req.body?.reason ?? 'manual_adjustment').trim();
      const notes = String(req.body?.notes ?? '').trim();

      if (!Number.isInteger(productId) || !Number.isInteger(changeQty) || changeQty === 0) {
        res.status(400).json({ error: 'Valid product and non-zero integer quantity delta required.' });
        return;
      }

      const updated = await db.transaction(async (tx) => {
        const rows = await tx.select().from(products).where(eq(products.id, productId)).limit(1);
        const prod = rows[0];
        if (!prod) {
          throw new Error('CLIENT_ERR:Product not found.');
        }
        const newQty = prod.stockQty + changeQty;
        if (newQty < 0) {
          throw new Error('CLIENT_ERR:Stock cannot become negative.');
        }

        const [upd] = await tx
          .update(products)
          .set({ stockQty: newQty, updatedAt: new Date() })
          .where(eq(products.id, productId))
          .returning();

        await tx.insert(stockMovements).values({
          productId,
          changeQty,
          previousQty: prod.stockQty,
          newQty,
          reason,
          referenceId: 'ADJ-ADMIN',
          notes,
          performedByUid: req.dbUser!.uid,
        });

        return upd;
      });

      await logAdminActivity(
        req.dbUser!,
        'ADJUST_STOCK',
        'product',
        String(productId),
        `Stock adjusted by ${changeQty} (${reason})`,
      );
      res.json({ product: updated });
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      if (msg.startsWith('CLIENT_ERR:')) {
        res.status(400).json({ error: msg.replace('CLIENT_ERR:', '') });
        return;
      }
      console.error('Stock adjustment failed:', error);
      res.status(500).json({ error: 'Failed to adjust inventory.' });
    }
  },
);

app.post(
  '/api/admin/inventory/batches',
  requireStaff(['store_manager', 'inventory_staff']),
  async (req: AuthRequest, res) => {
    try {
      const productId = Number(req.body?.productId);
      const batchCode = String(req.body?.batchCode ?? '').trim();
      const qty = parsePositiveInt(req.body?.qty, 0);
      const costPaise = parsePositiveInt(req.body?.costPaise, 0);
      const expiryDate = String(req.body?.expiryDate ?? '').trim();

      if (!Number.isInteger(productId) || !batchCode || qty <= 0) {
        res.status(400).json({ error: 'Product, batch code, and positive qty required.' });
        return;
      }

      const batch = await db.transaction(async (tx) => {
        const rows = await tx.select().from(products).where(eq(products.id, productId)).limit(1);
        const prod = rows[0];
        if (!prod) throw new Error('CLIENT_ERR:Product not found.');

        const [createdBatch] = await tx
          .insert(productBatches)
          .values({
            productId,
            batchCode,
            qty,
            costPaise: costPaise || prod.costPaise,
            expiryDate,
          })
          .returning();

        await tx
          .update(products)
          .set({
            stockQty: sql`${products.stockQty} + ${qty}`,
            ...(costPaise > 0 ? { costPaise } : {}),
            updatedAt: new Date(),
          })
          .where(eq(products.id, productId));

        await tx.insert(stockMovements).values({
          productId,
          changeQty: qty,
          previousQty: prod.stockQty,
          newQty: prod.stockQty + qty,
          reason: 'restock',
          referenceId: batchCode,
          notes: expiryDate ? `Batch ${batchCode} (Exp: ${expiryDate})` : `Batch ${batchCode}`,
          performedByUid: req.dbUser!.uid,
        });

        return createdBatch;
      });

      res.status(201).json({ batch });
    } catch (error) {
      console.error('Add batch failed:', error);
      res.status(500).json({ error: 'Failed to record batch.' });
    }
  },
);

// --- Orders & Delivery ---

app.put(
  '/api/admin/orders/:id/status',
  requireStaff(['store_manager', 'delivery_staff', 'billing_staff']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const status = String(req.body?.status ?? '').trim();
      const paymentStatus = req.body?.paymentStatus ? String(req.body.paymentStatus) : undefined;
      const assignedStaffId = req.body?.assignedStaffId ? Number(req.body.assignedStaffId) : undefined;

      const allowedStatuses = [
        'pending',
        'confirmed',
        'preparing',
        'ready_for_dispatch',
        'out_for_delivery',
        'delivered',
        'cancelled',
        'delivery_failed',
      ];
      if (!allowedStatuses.includes(status)) {
        res.status(400).json({ error: 'Invalid order status.' });
        return;
      }

      const updated = await db.transaction(async (tx) => {
        const rows = await tx.select().from(orders).where(eq(orders.id, id)).limit(1);
        const existing = rows[0];
        if (!existing) throw new Error('CLIENT_ERR:Order not found.');

        if (status === 'cancelled' && existing.status !== 'cancelled') {
          const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, id));
          for (const item of items) {
            const pRows = await tx
              .select()
              .from(products)
              .where(eq(products.id, item.productId))
              .limit(1);
            const prevQty = pRows[0]?.stockQty ?? 0;

            await tx
              .update(products)
              .set({ stockQty: sql`${products.stockQty} + ${item.qty}`, updatedAt: new Date() })
              .where(eq(products.id, item.productId));

            await tx.insert(stockMovements).values({
              productId: item.productId,
              changeQty: item.qty,
              previousQty: prevQty,
              newQty: prevQty + item.qty,
              reason: 'order_cancelled',
              referenceId: existing.orderNumber,
              notes: 'Admin cancelled order',
              performedByUid: req.dbUser!.uid,
            });
          }
        }

        const [upd] = await tx
          .update(orders)
          .set({
            status,
            ...(paymentStatus ? { paymentStatus } : {}),
            ...(status === 'delivered' && !paymentStatus ? { paymentStatus: 'paid' } : {}),
            ...(assignedStaffId ? { assignedStaffId } : {}),
            updatedAt: new Date(),
          })
          .where(eq(orders.id, id))
          .returning();

        return upd;
      });

      await logAdminActivity(
        req.dbUser!,
        'UPDATE_ORDER',
        'order',
        updated.orderNumber,
        `Status set to ${status}`,
      );
      res.json({ order: updated });
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      if (msg.startsWith('CLIENT_ERR:')) {
        res.status(400).json({ error: msg.replace('CLIENT_ERR:', '') });
        return;
      }
      console.error('Update order status failed:', error);
      res.status(500).json({ error: 'Failed to update order status.' });
    }
  },
);

// --- POS Billing ---

app.post(
  '/api/admin/pos/sales',
  requireStaff(['store_manager', 'billing_staff']),
  async (req: AuthRequest, res) => {
    try {
      const b = req.body ?? {};
      const customerName = String(b.customerName ?? 'Walk-in Customer').trim() || 'Walk-in Customer';
      const customerPhone = String(b.customerPhone ?? '').trim();
      const paymentMethod =
        b.paymentMethod === 'card' || b.paymentMethod === 'upi' ? b.paymentMethod : 'cash';
      const discountPaiseRequested = parsePositiveInt(b.discountPaise, 0);
      const rawItems = Array.isArray(b.items) ? b.items : [];

      if (rawItems.length === 0) {
        res.status(400).json({ error: 'Add at least one item to generate a POS bill.' });
        return;
      }

      const qtyByProduct = new Map<number, number>();
      for (const item of rawItems) {
        const pid = Number(item.productId);
        const qty = Number(item.qty);
        if (!Number.isInteger(pid) || pid <= 0 || !Number.isInteger(qty) || qty <= 0) {
          res.status(400).json({ error: 'Invalid item or quantity in POS bill.' });
          return;
        }
        qtyByProduct.set(pid, (qtyByProduct.get(pid) ?? 0) + qty);
      }

      const saleResult = await db.transaction(async (tx) => {
        const settingsRows = await tx.select().from(storeSettings).limit(1);
        const gstEnabled = settingsRows[0]?.gstEnabled ?? true;

        const productIds = Array.from(qtyByProduct.keys());
        const dbProducts = await tx
          .select()
          .from(products)
          .where(inArray(products.id, productIds));
        const prodMap = new Map(dbProducts.map((p) => [p.id, p]));

        let subtotalPaise = 0;
        let gstTotalPaise = 0;

        const lines: Array<{
          productId: number;
          productName: string;
          sku: string;
          qty: number;
          unitPricePaise: number;
          costPaise: number;
          gstRatePercent: number;
          taxPaise: number;
          lineTotalPaise: number;
          prevQty: number;
        }> = [];

        for (const [productId, qty] of qtyByProduct.entries()) {
          const prod = prodMap.get(productId);
          if (!prod) throw new Error('CLIENT_ERR:Product not found.');

          const updated = await tx
            .update(products)
            .set({ stockQty: sql`${products.stockQty} - ${qty}`, updatedAt: new Date() })
            .where(and(eq(products.id, productId), sql`${products.stockQty} >= ${qty}`))
            .returning();

          if (!updated[0]) {
            throw new Error(
              `CLIENT_ERR:Insufficient stock for ${prod.name}. Available: ${prod.stockQty}.`,
            );
          }

          const lineTotalPaise = prod.pricePaise * qty;
          const taxPaise = gstEnabled && prod.gstRatePercent > 0
            ? Math.round(
                lineTotalPaise - lineTotalPaise / (1 + prod.gstRatePercent / 100),
              )
            : 0;

          subtotalPaise += lineTotalPaise;
          gstTotalPaise += taxPaise;
          lines.push({
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku,
            qty,
            unitPricePaise: prod.pricePaise,
            costPaise: prod.costPaise,
            gstRatePercent: prod.gstRatePercent,
            taxPaise,
            lineTotalPaise,
            prevQty: prod.stockQty,
          });
        }

        const discountPaise = Math.min(discountPaiseRequested, subtotalPaise);
        const totalPaise = Math.max(0, subtotalPaise - discountPaise);
        const billNumber = generateOrderNumber('POS');

        const [sale] = await tx
          .insert(posSales)
          .values({
            billNumber,
            cashierUid: req.dbUser!.uid,
            customerName,
            customerPhone,
            paymentMethod,
            subtotalPaise,
            discountPaise,
            gstTotalPaise,
            totalPaise,
          })
          .returning();

        await tx.insert(posSaleItems).values(
          lines.map((l) => ({
            posSaleId: sale.id,
            productId: l.productId,
            productName: l.productName,
            sku: l.sku,
            qty: l.qty,
            unitPricePaise: l.unitPricePaise,
            costPaise: l.costPaise,
            gstRatePercent: l.gstRatePercent,
            taxPaise: l.taxPaise,
            lineTotalPaise: l.lineTotalPaise,
          })),
        );

        await tx.insert(stockMovements).values(
          lines.map((l) => ({
            productId: l.productId,
            changeQty: -l.qty,
            previousQty: l.prevQty,
            newQty: l.prevQty - l.qty,
            reason: 'pos_sale',
            referenceId: billNumber,
            notes: `In-store POS sale (${paymentMethod})`,
            performedByUid: req.dbUser!.uid,
          })),
        );

        return { ...sale, items: lines };
      });

      await logAdminActivity(
        req.dbUser!,
        'POS_SALE',
        'pos_sale',
        saleResult.billNumber,
        `POS bill ₹${(saleResult.totalPaise / 100).toFixed(2)}`,
      );
      res.status(201).json({ sale: saleResult });
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      if (msg.startsWith('CLIENT_ERR:')) {
        res.status(400).json({ error: msg.replace('CLIENT_ERR:', '') });
        return;
      }
      console.error('POS sale failed:', error);
      res.status(500).json({ error: 'Failed to complete POS sale.' });
    }
  },
);

// --- Suppliers & Purchases ---

app.post(
  '/api/admin/suppliers',
  requireStaff(['store_manager', 'inventory_staff']),
  async (req: AuthRequest, res) => {
    try {
      const b = req.body ?? {};
      const name = String(b.name ?? '').trim();
      const phone = String(b.phone ?? '').trim();
      if (!name || !phone) {
        res.status(400).json({ error: 'Supplier name and phone are required.' });
        return;
      }
      const [created] = await db
        .insert(suppliers)
        .values({
          name,
          contactPerson: String(b.contactPerson ?? '').trim(),
          phone,
          email: String(b.email ?? '').trim(),
          gstin: String(b.gstin ?? '').trim(),
          address: String(b.address ?? '').trim(),
        })
        .returning();

      await logAdminActivity(
        req.dbUser!,
        'CREATE_SUPPLIER',
        'supplier',
        String(created.id),
        `Added supplier ${created.name}`,
      );
      res.status(201).json({ supplier: created });
    } catch (error) {
      console.error('Create supplier failed:', error);
      res.status(500).json({ error: 'Failed to create supplier.' });
    }
  },
);

app.post(
  '/api/admin/purchase-orders',
  requireStaff(['store_manager', 'inventory_staff']),
  async (req: AuthRequest, res) => {
    try {
      const b = req.body ?? {};
      const supplierId = Number(b.supplierId);
      const invoiceNumber = String(b.invoiceNumber ?? '').trim();
      const purchaseDate = String(b.purchaseDate ?? new Date().toISOString().slice(0, 10));
      const receiveImmediately = Boolean(b.receiveImmediately);
      const paidPaise = parsePositiveInt(b.paidPaise, 0);
      const rawItems = Array.isArray(b.items) ? b.items : [];

      if (!Number.isInteger(supplierId) || rawItems.length === 0) {
        res.status(400).json({ error: 'Supplier and at least one purchase item are required.' });
        return;
      }

      const createdPo = await db.transaction(async (tx) => {
        let totalPaise = 0;
        const lines: Array<{
          productId: number;
          qty: number;
          unitCostPaise: number;
          lineTotalPaise: number;
          batchCode: string;
          expiryDate: string;
        }> = [];

        for (const item of rawItems) {
          const productId = Number(item.productId);
          const qty = parsePositiveInt(item.qty, 0);
          const unitCostPaise = parsePositiveInt(item.unitCostPaise, 0);
          if (!Number.isInteger(productId) || qty <= 0 || unitCostPaise <= 0) {
            throw new Error('CLIENT_ERR:Each purchase line needs valid product, qty, and cost.');
          }
          const lineTotalPaise = qty * unitCostPaise;
          totalPaise += lineTotalPaise;
          lines.push({
            productId,
            qty,
            unitCostPaise,
            lineTotalPaise,
            batchCode: String(item.batchCode ?? `PO-${Date.now().toString().slice(-5)}`).trim(),
            expiryDate: String(item.expiryDate ?? '').trim(),
          });
        }

        const effectivePaid = Math.min(paidPaise, totalPaise);
        const paymentStatus =
          effectivePaid >= totalPaise ? 'paid' : effectivePaid > 0 ? 'partial' : 'unpaid';
        const poNumber = generateOrderNumber('PO');

        const [po] = await tx
          .insert(purchaseOrders)
          .values({
            poNumber,
            supplierId,
            invoiceNumber,
            status: receiveImmediately ? 'received' : 'ordered',
            paymentStatus,
            totalPaise,
            paidPaise: effectivePaid,
            purchaseDate,
            notes: String(b.notes ?? '').trim(),
            createdByUid: req.dbUser!.uid,
          })
          .returning();

        await tx.insert(purchaseOrderItems).values(
          lines.map((l) => ({
            purchaseOrderId: po.id,
            ...l,
          })),
        );

        const unpaidBalance = totalPaise - effectivePaid;
        if (unpaidBalance > 0) {
          await tx
            .update(suppliers)
            .set({ outstandingPaise: sql`${suppliers.outstandingPaise} + ${unpaidBalance}` })
            .where(eq(suppliers.id, supplierId));
        }

        if (receiveImmediately) {
          for (const l of lines) {
            const pRows = await tx
              .select()
              .from(products)
              .where(eq(products.id, l.productId))
              .limit(1);
            const prevQty = pRows[0]?.stockQty ?? 0;

            await tx
              .update(products)
              .set({
                stockQty: sql`${products.stockQty} + ${l.qty}`,
                costPaise: l.unitCostPaise,
                updatedAt: new Date(),
              })
              .where(eq(products.id, l.productId));

            await tx.insert(productBatches).values({
              productId: l.productId,
              batchCode: l.batchCode,
              qty: l.qty,
              costPaise: l.unitCostPaise,
              expiryDate: l.expiryDate,
            });

            await tx.insert(stockMovements).values({
              productId: l.productId,
              changeQty: l.qty,
              previousQty: prevQty,
              newQty: prevQty + l.qty,
              reason: 'purchase_received',
              referenceId: poNumber,
              notes: `Received via PO ${poNumber}`,
              performedByUid: req.dbUser!.uid,
            });
          }
        }

        return po;
      });

      await logAdminActivity(
        req.dbUser!,
        'CREATE_PURCHASE',
        'purchase_order',
        createdPo.poNumber,
        `Purchase order ${createdPo.poNumber} (${createdPo.status})`,
      );
      res.status(201).json({ purchaseOrder: createdPo });
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      if (msg.startsWith('CLIENT_ERR:')) {
        res.status(400).json({ error: msg.replace('CLIENT_ERR:', '') });
        return;
      }
      console.error('Create PO failed:', error);
      res.status(500).json({ error: 'Failed to create purchase order.' });
    }
  },
);

app.post(
  '/api/admin/purchase-orders/:id/receive',
  requireStaff(['store_manager', 'inventory_staff']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const po = await db.transaction(async (tx) => {
        const rows = await tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, id)).limit(1);
        const existing = rows[0];
        if (!existing) throw new Error('CLIENT_ERR:Purchase order not found.');
        if (existing.status === 'received') {
          throw new Error('CLIENT_ERR:Purchase order already received.');
        }

        const items = await tx
          .select()
          .from(purchaseOrderItems)
          .where(eq(purchaseOrderItems.purchaseOrderId, id));

        for (const l of items) {
          const pRows = await tx
            .select()
            .from(products)
            .where(eq(products.id, l.productId))
            .limit(1);
          const prevQty = pRows[0]?.stockQty ?? 0;

          await tx
            .update(products)
            .set({
              stockQty: sql`${products.stockQty} + ${l.qty}`,
              costPaise: l.unitCostPaise,
              updatedAt: new Date(),
            })
            .where(eq(products.id, l.productId));

          await tx.insert(productBatches).values({
            productId: l.productId,
            batchCode: l.batchCode || existing.poNumber,
            qty: l.qty,
            costPaise: l.unitCostPaise,
            expiryDate: l.expiryDate,
          });

          await tx.insert(stockMovements).values({
            productId: l.productId,
            changeQty: l.qty,
            previousQty: prevQty,
            newQty: prevQty + l.qty,
            reason: 'purchase_received',
            referenceId: existing.poNumber,
            notes: `Received PO ${existing.poNumber}`,
            performedByUid: req.dbUser!.uid,
          });
        }

        const [upd] = await tx
          .update(purchaseOrders)
          .set({ status: 'received' })
          .where(eq(purchaseOrders.id, id))
          .returning();
        return upd;
      });

      res.json({ purchaseOrder: po });
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      if (msg.startsWith('CLIENT_ERR:')) {
        res.status(400).json({ error: msg.replace('CLIENT_ERR:', '') });
        return;
      }
      console.error('Receive PO failed:', error);
      res.status(500).json({ error: 'Failed to receive purchase order.' });
    }
  },
);

// --- Coupons, Reviews, Returns, Expenses ---

app.post('/api/admin/coupons', requireStaff(['store_manager']), async (req: AuthRequest, res) => {
  try {
    const b = req.body ?? {};
    const code = String(b.code ?? '').trim().toUpperCase();
    const discountType = b.discountType === 'fixed' ? 'fixed' : 'percent';
    const discountValue = parsePositiveInt(b.discountValue, 0);
    if (!code || discountValue <= 0) {
      res.status(400).json({ error: 'Valid coupon code and discount value required.' });
      return;
    }

    const [created] = await db
      .insert(coupons)
      .values({
        code,
        description: String(b.description ?? '').trim(),
        discountType,
        discountValue,
        minOrderPaise: parsePositiveInt(b.minOrderPaise, 0),
        maxDiscountPaise: parsePositiveInt(b.maxDiscountPaise, 0),
        usageLimit: parsePositiveInt(b.usageLimit, 0),
        expiresAt: String(b.expiresAt ?? '').trim(),
        isActive: true,
      })
      .returning();

    res.status(201).json({ coupon: created });
  } catch (error) {
    console.error('Create coupon failed:', error);
    res.status(400).json({ error: 'Could not create coupon (code may already exist).' });
  }
});

app.put('/api/admin/coupons/:id', requireStaff(['store_manager']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [updated] = await db
      .update(coupons)
      .set({ isActive: Boolean(req.body?.isActive) })
      .where(eq(coupons.id, id))
      .returning();
    res.json({ coupon: updated });
  } catch (error) {
    console.error('Toggle coupon failed:', error);
    res.status(500).json({ error: 'Failed to update coupon.' });
  }
});

app.put('/api/admin/reviews/:id', requireStaff(['store_manager']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [updated] = await db
      .update(productReviews)
      .set({ isApproved: Boolean(req.body?.isApproved) })
      .where(eq(productReviews.id, id))
      .returning();
    res.json({ review: updated });
  } catch (error) {
    console.error('Review moderation failed:', error);
    res.status(500).json({ error: 'Failed to moderate review.' });
  }
});

app.put('/api/admin/returns/:id', requireStaff(['store_manager']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const status = String(req.body?.status ?? 'approved');
    const inspectionNotes = String(req.body?.inspectionNotes ?? '').trim();
    const restockSellable = Boolean(req.body?.restockSellable);

    const updated = await db.transaction(async (tx) => {
      const rows = await tx.select().from(returns).where(eq(returns.id, id)).limit(1);
      const ret = rows[0];
      if (!ret) throw new Error('CLIENT_ERR:Return request not found.');

      const [upd] = await tx
        .update(returns)
        .set({
          status,
          inspectionNotes,
          restockSellable,
          processedByUid: req.dbUser!.uid,
        })
        .where(eq(returns.id, id))
        .returning();

      // Only restock if admin explicitly inspected and marked sellable!
      if ((status === 'approved' || status === 'refunded') && restockSellable && ret.status === 'requested') {
        const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, ret.orderId));
        for (const item of items) {
          const pRows = await tx
            .select()
            .from(products)
            .where(eq(products.id, item.productId))
            .limit(1);
          const prevQty = pRows[0]?.stockQty ?? 0;

          await tx
            .update(products)
            .set({ stockQty: sql`${products.stockQty} + ${item.qty}`, updatedAt: new Date() })
            .where(eq(products.id, item.productId));

          await tx.insert(stockMovements).values({
            productId: item.productId,
            changeQty: item.qty,
            previousQty: prevQty,
            newQty: prevQty + item.qty,
            reason: 'return_restock',
            referenceId: `RET-${ret.id}`,
            notes: `Inspected return restock: ${inspectionNotes}`,
            performedByUid: req.dbUser!.uid,
          });
        }
      }
      return upd;
    });

    res.json({ returnRequest: updated });
  } catch (error) {
    console.error('Process return failed:', error);
    res.status(500).json({ error: 'Failed to process return.' });
  }
});

app.post('/api/admin/expenses', requireStaff(['store_manager']), async (req: AuthRequest, res) => {
  try {
    const b = req.body ?? {};
    const category = String(b.category ?? '').trim();
    const description = String(b.description ?? '').trim();
    const amountPaise = parsePositiveInt(b.amountPaise, 0);
    const expenseDate = String(b.expenseDate ?? new Date().toISOString().slice(0, 10));
    const paymentMode = String(b.paymentMode ?? 'cash');

    if (!category || !description || amountPaise <= 0) {
      res.status(400).json({ error: 'Category, description, and positive amount are required.' });
      return;
    }

    const [created] = await db
      .insert(expenses)
      .values({
        category,
        description,
        amountPaise,
        expenseDate,
        paymentMode,
        recordedByUid: req.dbUser!.uid,
      })
      .returning();

    res.status(201).json({ expense: created });
  } catch (error) {
    console.error('Create expense failed:', error);
    res.status(500).json({ error: 'Failed to record expense.' });
  }
});

app.delete('/api/admin/expenses/:id', requireStaff(['store_manager']), async (req: AuthRequest, res) => {
  try {
    await db.delete(expenses).where(eq(expenses.id, Number(req.params.id)));
    res.json({ deleted: true });
  } catch (error) {
    console.error('Delete expense failed:', error);
    res.status(500).json({ error: 'Failed to delete expense.' });
  }
});

// --- Employees, Settings & Backup ---

app.post('/api/admin/staff', requireStaff([]), async (req: AuthRequest, res) => {
  try {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const name = String(req.body?.name ?? '').trim();
    const role = String(req.body?.role ?? 'billing_staff');
    const phone = String(req.body?.phone ?? '').trim();

    if (!email || !email.includes('@') || !isStaffRole(role)) {
      res.status(400).json({ error: 'Valid staff email and role required.' });
      return;
    }

    const [invite] = await db
      .insert(staffInvites)
      .values({
        email,
        name,
        role,
        phone,
        isActive: true,
        createdByUid: req.dbUser!.uid,
      })
      .onConflictDoUpdate({
        target: staffInvites.email,
        set: { name, role, phone, isActive: true },
      })
      .returning();

    // Also update existing user row if they already signed in previously
    await db
      .update(users)
      .set({ role, ...(name ? { name } : {}), ...(phone ? { phone } : {}) })
      .where(eq(users.email, email));

    await logAdminActivity(
      req.dbUser!,
      'ASSIGN_STAFF_ROLE',
      'staff',
      email,
      `Assigned role ${role} to ${email}`,
    );
    res.status(201).json({ invite });
  } catch (error) {
    console.error('Assign staff role failed:', error);
    res.status(500).json({ error: 'Failed to save employee role.' });
  }
});

app.post('/api/admin/staff-credentials', requireStaff([]), async (req: AuthRequest, res) => {
  try {
    const username = String(req.body?.username ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const name = String(req.body?.name ?? '').trim() || username;
    const role = String(req.body?.role ?? 'billing_staff');

    if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
      res.status(400).json({ error: 'Username must be 3–32 characters.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }
    if (!isStaffRole(role)) {
      res.status(400).json({ error: 'Invalid staff role.' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const [cred] = await db
      .insert(adminCredentials)
      .values({
        username,
        passwordHash: hash,
        salt,
        role,
        name,
        email: `${username}@saarasupermart.local`,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: adminCredentials.username,
        set: { passwordHash: hash, salt, role, name, isActive: true },
      })
      .returning();

    await logAdminActivity(
      req.dbUser!,
      'UPSERT_STAFF_LOGIN',
      'staff_credential',
      username,
      `Set username/password login for ${username} (${role})`,
    );

    res.status(201).json({
      credential: {
        id: cred.id,
        username: cred.username,
        name: cred.name,
        role: cred.role,
      },
    });
  } catch (error) {
    console.error('Save staff credentials failed:', error);
    res.status(500).json({ error: 'Failed to save staff login credentials.' });
  }
});

app.put('/api/admin/settings', requireStaff([]), async (req: AuthRequest, res) => {
  try {
    const b = req.body ?? {};
    const existing = await db.select().from(storeSettings).limit(1);
    const id = existing[0]?.id;
    const payload = {
      storeName: String(b.storeName ?? 'Saara Super Mart').trim(),
      storeTagline: String(b.storeTagline ?? '').trim(),
      whatsappNumber: String(b.whatsappNumber ?? '+91 9363289822').trim(),
      supportEmail: String(b.supportEmail ?? '').trim(),
      address: String(b.address ?? '').trim(),
      gstin: String(b.gstin ?? '').trim().toUpperCase(),
      stateCode: String(b.stateCode ?? '33').trim(),
      freeDeliveryThresholdPaise: parsePositiveInt(b.freeDeliveryThresholdPaise, 50000),
      deliveryFeePaise: parsePositiveInt(b.deliveryFeePaise, 4000),
      gstEnabled: Boolean(b.gstEnabled),
      loyaltyEarnRatePercent: parsePositiveInt(b.loyaltyEarnRatePercent, 2),
      updatedAt: new Date(),
    };

    const [saved] = id
      ? await db.update(storeSettings).set(payload).where(eq(storeSettings.id, id)).returning()
      : await db.insert(storeSettings).values(payload).returning();

    await logAdminActivity(
      req.dbUser!,
      'UPDATE_SETTINGS',
      'store_settings',
      String(saved.id),
      'Updated store & GST configuration',
    );
    res.json({ settings: saved });
  } catch (error) {
    console.error('Update settings failed:', error);
    res.status(500).json({ error: 'Failed to save store settings.' });
  }
});

app.get('/api/admin/backup', requireStaff([]), async (_req, res) => {
  try {
    const [cats, prods, ords, items, sups, exps, sets] = await Promise.all([
      db.select().from(categories),
      db.select().from(products),
      db.select().from(orders),
      db.select().from(orderItems),
      db.select().from(suppliers),
      db.select().from(expenses),
      db.select().from(storeSettings),
    ]);
    res.json({
      exportedAt: new Date().toISOString(),
      categories: cats,
      products: prods,
      orders: ords,
      orderItems: items,
      suppliers: sups,
      expenses: exps,
      storeSettings: sets,
    });
  } catch (error) {
    console.error('Backup export failed:', error);
    res.status(500).json({ error: 'Failed to generate backup.' });
  }
});

// ============================================================================
// VITE DEV MIDDLEWARE / PRODUCTION STATIC HOSTING & SPA ROUTING
// ============================================================================

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Saara Super Mart server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
