export interface Category {
  id: number;
  name: string;
  slug: string;
  description: string;
  imageUrl: string;
  displayOrder: number;
  isActive: boolean;
}

export interface Product {
  id: number;
  categoryId: number;
  name: string;
  slug: string;
  sku: string;
  barcode: string;
  description: string;
  unit: string;
  pricePaise: number;
  mrpPaise: number;
  costPaise: number;
  gstRatePercent: number;
  hsnCode: string;
  stockQty: number;
  lowStockThreshold: number;
  imageUrl: string;
  isFeatured: boolean;
  isBestseller: boolean;
  isActive: boolean;
  avgRating?: number;
  reviewCount?: number;
}

export interface StoreSettings {
  id: number;
  storeName: string;
  storeTagline: string;
  whatsappNumber: string;
  supportEmail: string;
  address: string;
  gstin: string;
  stateCode: string;
  freeDeliveryThresholdPaise: number;
  deliveryFeePaise: number;
  gstEnabled: boolean;
  loyaltyEarnRatePercent: number;
}

export interface CouponPublic {
  code: string;
  description: string;
  discountType: string;
  discountValue: number;
  minOrderPaise: number;
}

export interface Coupon extends CouponPublic {
  id: number;
  maxDiscountPaise: number;
  usageLimit: number;
  usedCount: number;
  expiresAt: string;
  isActive: boolean;
}

export interface CartItem {
  product: Product;
  qty: number;
}

export interface OrderItem {
  id?: number;
  orderId?: number;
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
}

export interface Order {
  id: number;
  orderNumber: string;
  userId: number | null;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  deliveryType: string;
  deliveryAddress: string;
  deliveryNotes: string;
  paymentMethod: string;
  paymentStatus: string;
  status: string;
  subtotalPaise: number;
  discountPaise: number;
  deliveryChargePaise: number;
  gstTotalPaise: number;
  loyaltyRedeemedPoints: number;
  loyaltyDiscountPaise: number;
  totalPaise: number;
  couponCode: string;
  assignedStaffId: number | null;
  createdAt: string;
  updatedAt?: string;
  items: OrderItem[];
}

export interface CustomerAddress {
  id: number;
  userId: number;
  label: string;
  recipientName: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  name: string;
  phone: string;
  role: string;
  isActive: boolean;
  loyaltyPoints: number;
  createdAt: string;
}

export interface ProductReview {
  id: number;
  productId: number;
  userId: number;
  authorName: string;
  rating: number;
  comment: string;
  isApproved: boolean;
  createdAt: string;
}

export interface LoyaltyTransaction {
  id: number;
  userId: number;
  pointsDelta: number;
  reason: string;
  referenceId: string;
  createdAt: string;
}

export interface ReturnRequest {
  id: number;
  orderId: number;
  userId: number | null;
  reason: string;
  status: string;
  refundAmountPaise: number;
  inspectionNotes: string;
  restockSellable: boolean;
  createdAt: string;
}

export interface StockMovement {
  id: number;
  productId: number;
  changeQty: number;
  previousQty: number;
  newQty: number;
  reason: string;
  referenceId: string;
  notes: string;
  performedByUid: string;
  createdAt: string;
}

export interface ProductBatch {
  id: number;
  productId: number;
  batchCode: string;
  qty: number;
  costPaise: number;
  expiryDate: string;
  receivedAt: string;
}

export interface Supplier {
  id: number;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  gstin: string;
  address: string;
  outstandingPaise: number;
  isActive: boolean;
}

export interface PurchaseOrder {
  id: number;
  poNumber: string;
  supplierId: number;
  invoiceNumber: string;
  status: string;
  paymentStatus: string;
  totalPaise: number;
  paidPaise: number;
  purchaseDate: string;
  notes: string;
  items: Array<{
    id: number;
    productId: number;
    qty: number;
    unitCostPaise: number;
    lineTotalPaise: number;
    batchCode: string;
    expiryDate: string;
  }>;
}

export interface PosSale {
  id: number;
  billNumber: string;
  cashierUid: string;
  customerName: string;
  customerPhone: string;
  paymentMethod: string;
  subtotalPaise: number;
  discountPaise: number;
  gstTotalPaise: number;
  totalPaise: number;
  createdAt: string;
  items: Array<{
    id?: number;
    productId: number;
    productName: string;
    sku: string;
    qty: number;
    unitPricePaise: number;
    costPaise: number;
    gstRatePercent: number;
    taxPaise: number;
    lineTotalPaise: number;
  }>;
}

export interface Expense {
  id: number;
  category: string;
  description: string;
  amountPaise: number;
  expenseDate: string;
  paymentMode: string;
  createdAt: string;
}

export interface StaffInvite {
  id: number;
  email: string;
  name: string;
  role: string;
  phone: string;
  isActive: boolean;
}

export interface StaffCredentialSummary {
  id: number;
  username: string;
  name: string;
  role: string;
  isActive: boolean;
  createdAt: string;
}

export interface ActivityLog {
  id: number;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}
