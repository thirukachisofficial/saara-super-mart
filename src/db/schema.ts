import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  name: text('name').notNull().default(''),
  phone: text('phone').notNull().default(''),
  role: text('role').notNull().default('customer'), // super_admin | admin | store_manager | inventory_staff | billing_staff | delivery_staff | customer
  isActive: boolean('is_active').notNull().default(true),
  loyaltyPoints: integer('loyalty_points').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const staffInvites = pgTable('staff_invites', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull().default(''),
  role: text('role').notNull().default('billing_staff'),
  phone: text('phone').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdByUid: text('created_by_uid').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  description: text('description').notNull().default(''),
  imageUrl: text('image_url').notNull().default(''),
  displayOrder: integer('display_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  categoryId: integer('category_id')
    .references(() => categories.id)
    .notNull(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  sku: text('sku').notNull().unique(),
  barcode: text('barcode').notNull().default(''),
  description: text('description').notNull().default(''),
  unit: text('unit').notNull().default('1 kg'),
  pricePaise: integer('price_paise').notNull(),
  mrpPaise: integer('mrp_paise').notNull(),
  costPaise: integer('cost_paise').notNull().default(0),
  gstRatePercent: integer('gst_rate_percent').notNull().default(5),
  hsnCode: text('hsn_code').notNull().default(''),
  stockQty: integer('stock_qty').notNull().default(0),
  lowStockThreshold: integer('low_stock_threshold').notNull().default(10),
  imageUrl: text('image_url').notNull().default(''),
  isFeatured: boolean('is_featured').notNull().default(false),
  isBestseller: boolean('is_bestseller').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const productBatches = pgTable('product_batches', {
  id: serial('id').primaryKey(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  batchCode: text('batch_code').notNull(),
  qty: integer('qty').notNull().default(0),
  costPaise: integer('cost_paise').notNull().default(0),
  expiryDate: text('expiry_date').notNull().default(''),
  receivedAt: timestamp('received_at').defaultNow().notNull(),
});

export const customerAddresses = pgTable('customer_addresses', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  label: text('label').notNull().default('Home'),
  recipientName: text('recipient_name').notNull(),
  phone: text('phone').notNull(),
  line1: text('line1').notNull(),
  line2: text('line2').notNull().default(''),
  city: text('city').notNull(),
  state: text('state').notNull().default('Tamil Nadu'),
  pincode: text('pincode').notNull(),
  isDefault: boolean('is_default').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const coupons = pgTable('coupons', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  description: text('description').notNull().default(''),
  discountType: text('discount_type').notNull().default('percent'), // percent | fixed
  discountValue: integer('discount_value').notNull(), // % (1-90) or paise
  minOrderPaise: integer('min_order_paise').notNull().default(0),
  maxDiscountPaise: integer('max_discount_paise').notNull().default(0),
  usageLimit: integer('usage_limit').notNull().default(0), // 0 = unlimited
  usedCount: integer('used_count').notNull().default(0),
  expiresAt: text('expires_at').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  orderNumber: text('order_number').notNull().unique(),
  userId: integer('user_id').references(() => users.id),
  customerName: text('customer_name').notNull(),
  customerPhone: text('customer_phone').notNull(),
  customerEmail: text('customer_email').notNull().default(''),
  deliveryType: text('delivery_type').notNull().default('delivery'), // delivery | pickup
  deliveryAddress: text('delivery_address').notNull().default(''),
  deliveryNotes: text('delivery_notes').notNull().default(''),
  paymentMethod: text('payment_method').notNull().default('cod'), // cod | upi_on_delivery | store_pickup_pay
  paymentStatus: text('payment_status').notNull().default('pending'), // pending | paid | refunded
  status: text('status').notNull().default('pending'), // pending | confirmed | preparing | ready_for_dispatch | out_for_delivery | delivered | cancelled | delivery_failed
  subtotalPaise: integer('subtotal_paise').notNull(),
  discountPaise: integer('discount_paise').notNull().default(0),
  deliveryChargePaise: integer('delivery_charge_paise').notNull().default(0),
  gstTotalPaise: integer('gst_total_paise').notNull().default(0),
  loyaltyRedeemedPoints: integer('loyalty_redeemed_points').notNull().default(0),
  loyaltyDiscountPaise: integer('loyalty_discount_paise').notNull().default(0),
  totalPaise: integer('total_paise').notNull(),
  couponCode: text('coupon_code').notNull().default(''),
  assignedStaffId: integer('assigned_staff_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id)
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  productName: text('product_name').notNull(),
  sku: text('sku').notNull(),
  unit: text('unit').notNull(),
  qty: integer('qty').notNull(),
  unitPricePaise: integer('unit_price_paise').notNull(),
  costPaise: integer('cost_paise').notNull().default(0),
  gstRatePercent: integer('gst_rate_percent').notNull().default(5),
  taxPaise: integer('tax_paise').notNull().default(0),
  lineTotalPaise: integer('line_total_paise').notNull(),
});

export const stockMovements = pgTable('stock_movements', {
  id: serial('id').primaryKey(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  changeQty: integer('change_qty').notNull(),
  previousQty: integer('previous_qty').notNull(),
  newQty: integer('new_qty').notNull(),
  reason: text('reason').notNull(),
  referenceId: text('reference_id').notNull().default(''),
  notes: text('notes').notNull().default(''),
  performedByUid: text('performed_by_uid').notNull().default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const suppliers = pgTable('suppliers', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  contactPerson: text('contact_person').notNull().default(''),
  phone: text('phone').notNull(),
  email: text('email').notNull().default(''),
  gstin: text('gstin').notNull().default(''),
  address: text('address').notNull().default(''),
  outstandingPaise: integer('outstanding_paise').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const purchaseOrders = pgTable('purchase_orders', {
  id: serial('id').primaryKey(),
  poNumber: text('po_number').notNull().unique(),
  supplierId: integer('supplier_id')
    .references(() => suppliers.id)
    .notNull(),
  invoiceNumber: text('invoice_number').notNull().default(''),
  status: text('status').notNull().default('ordered'), // ordered | received | cancelled
  paymentStatus: text('payment_status').notNull().default('unpaid'), // unpaid | partial | paid
  totalPaise: integer('total_paise').notNull().default(0),
  paidPaise: integer('paid_paise').notNull().default(0),
  purchaseDate: text('purchase_date').notNull(),
  notes: text('notes').notNull().default(''),
  createdByUid: text('created_by_uid').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const purchaseOrderItems = pgTable('purchase_order_items', {
  id: serial('id').primaryKey(),
  purchaseOrderId: integer('purchase_order_id')
    .references(() => purchaseOrders.id)
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  qty: integer('qty').notNull(),
  unitCostPaise: integer('unit_cost_paise').notNull(),
  lineTotalPaise: integer('line_total_paise').notNull(),
  batchCode: text('batch_code').notNull().default(''),
  expiryDate: text('expiry_date').notNull().default(''),
});

export const posSales = pgTable('pos_sales', {
  id: serial('id').primaryKey(),
  billNumber: text('bill_number').notNull().unique(),
  cashierUid: text('cashier_uid').notNull(),
  customerName: text('customer_name').notNull().default('Walk-in Customer'),
  customerPhone: text('customer_phone').notNull().default(''),
  paymentMethod: text('payment_method').notNull().default('cash'), // cash | card | upi
  subtotalPaise: integer('subtotal_paise').notNull(),
  discountPaise: integer('discount_paise').notNull().default(0),
  gstTotalPaise: integer('gst_total_paise').notNull().default(0),
  totalPaise: integer('total_paise').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const posSaleItems = pgTable('pos_sale_items', {
  id: serial('id').primaryKey(),
  posSaleId: integer('pos_sale_id')
    .references(() => posSales.id)
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  productName: text('product_name').notNull(),
  sku: text('sku').notNull(),
  qty: integer('qty').notNull(),
  unitPricePaise: integer('unit_price_paise').notNull(),
  costPaise: integer('cost_paise').notNull().default(0),
  gstRatePercent: integer('gst_rate_percent').notNull().default(5),
  taxPaise: integer('tax_paise').notNull().default(0),
  lineTotalPaise: integer('line_total_paise').notNull(),
});

export const expenses = pgTable('expenses', {
  id: serial('id').primaryKey(),
  category: text('category').notNull(),
  description: text('description').notNull(),
  amountPaise: integer('amount_paise').notNull(),
  expenseDate: text('expense_date').notNull(),
  paymentMode: text('payment_mode').notNull().default('cash'),
  recordedByUid: text('recorded_by_uid').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const productReviews = pgTable('product_reviews', {
  id: serial('id').primaryKey(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  authorName: text('author_name').notNull(),
  rating: integer('rating').notNull(),
  comment: text('comment').notNull(),
  isApproved: boolean('is_approved').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const wishlists = pgTable('wishlists', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const loyaltyTransactions = pgTable('loyalty_transactions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  pointsDelta: integer('points_delta').notNull(),
  reason: text('reason').notNull(),
  referenceId: text('reference_id').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const returns = pgTable('returns', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id)
    .notNull(),
  userId: integer('user_id').references(() => users.id),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('requested'), // requested | approved | rejected | refunded
  refundAmountPaise: integer('refund_amount_paise').notNull().default(0),
  inspectionNotes: text('inspection_notes').notNull().default(''),
  restockSellable: boolean('restock_sellable').notNull().default(false),
  processedByUid: text('processed_by_uid').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const storeSettings = pgTable('store_settings', {
  id: serial('id').primaryKey(),
  storeName: text('store_name').notNull().default('Saara Super Mart'),
  storeTagline: text('store_tagline')
    .notNull()
    .default('Fresh produce, pantry staples, and daily essentials delivered with care.'),
  whatsappNumber: text('whatsapp_number').notNull().default('+91 9363289822'),
  supportEmail: text('support_email').notNull().default('support@saarasupermart.in'),
  address: text('address')
    .notNull()
    .default('42 Avinashi Road, Tiruppur, Tamil Nadu 641602'),
  gstin: text('gstin').notNull().default(''),
  stateCode: text('state_code').notNull().default('33'),
  freeDeliveryThresholdPaise: integer('free_delivery_threshold_paise').notNull().default(50000),
  deliveryFeePaise: integer('delivery_fee_paise').notNull().default(4000),
  gstEnabled: boolean('gst_enabled').notNull().default(true),
  loyaltyEarnRatePercent: integer('loyalty_earn_rate_percent').notNull().default(2),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const adminActivityLogs = pgTable('admin_activity_logs', {
  id: serial('id').primaryKey(),
  actorUid: text('actor_uid').notNull(),
  actorEmail: text('actor_email').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull().default(''),
  details: text('details').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const adminCredentials = pgTable('admin_credentials', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  salt: text('salt').notNull(),
  role: text('role').notNull().default('super_admin'),
  name: text('name').notNull().default('Store Admin'),
  email: text('email').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const uploadedImages = pgTable('uploaded_images', {
  id: serial('id').primaryKey(),
  filename: text('filename').notNull(),
  mimeType: text('mime_type').notNull(),
  dataBase64: text('data_base64').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  uploadedByUid: text('uploaded_by_uid').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

