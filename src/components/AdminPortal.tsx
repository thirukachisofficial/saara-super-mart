import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Boxes,
  ClipboardList,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FolderTree,
  Image as ImageIcon,
  KeyRound,
  Lock,
  LogOut,
  Package,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Settings as SettingsIcon,
  Shield,
  ShoppingCart,
  Tag,
  Truck,
  Upload,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  authFetch,
  getAdminSessionToken,
  logOut,
  setAdminSessionToken,
  signInWithGoogle,
} from '../lib/firebase.ts';
import {
  buildWhatsAppSupportUrl,
  downloadCsv,
  formatRupees,
  parseCsvText,
} from '../lib/format.ts';
import type {
  ActivityLog,
  Category,
  Coupon,
  Expense,
  Order,
  PosSale,
  Product,
  ProductBatch,
  ProductReview,
  PurchaseOrder,
  ReturnRequest,
  StaffCredentialSummary,
  StaffInvite,
  StockMovement,
  StoreSettings,
  Supplier,
  UserProfile,
} from '../types.ts';
import { InvoiceModal } from './InvoiceModal.tsx';
import { ProductImage } from './ProductImage.tsx';

interface AdminPortalProps {
  firebaseUser: User | null;
  authReady: boolean;
  onNavigateStore: () => void;
}

type AdminSection =
  | 'dashboard'
  | 'pos'
  | 'orders'
  | 'delivery'
  | 'products'
  | 'categories'
  | 'inventory'
  | 'stock_history'
  | 'suppliers'
  | 'purchases'
  | 'customers'
  | 'coupons'
  | 'reviews'
  | 'returns'
  | 'expenses'
  | 'reports'
  | 'employees'
  | 'settings'
  | 'logs';

export function AdminPortal({ firebaseUser, authReady, onNavigateStore }: AdminPortalProps) {
  const [section, setSection] = useState<AdminSection>('dashboard');
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [actionErr, setActionErr] = useState('');

  // Admin password auth & first-run setup
  const [hasPasswordSession, setHasPasswordSession] = useState<boolean>(() =>
    Boolean(getAdminSessionToken()),
  );
  const [adminAuthStatus, setAdminAuthStatus] = useState<{
    needsFirstRunSetup: boolean;
    envConfigured: boolean;
  } | null>(null);
  const [loginForm, setLoginForm] = useState({ username: '', password: '' });
  const [setupForm, setSetupForm] = useState({
    name: 'Store Super Admin',
    username: 'admin',
    password: '',
    confirmPassword: '',
  });
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginErr, setLoginErr] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadErr, setUploadErr] = useState('');

  // Admin data bundle
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [batches, setBatches] = useState<ProductBatch[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [returnsList, setReturnsList] = useState<ReturnRequest[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [posSales, setPosSales] = useState<PosSale[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [staffInvites, setStaffInvites] = useState<StaffInvite[]>([]);
  const [staffCredentials, setStaffCredentials] = useState<StaffCredentialSummary[]>([]);
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);

  // Print modals
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [invoicePos, setInvoicePos] = useState<PosSale | null>(null);

  // Order filters
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');

  // Product modal / form
  const [productSearch, setProductSearch] = useState('');
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const [productForm, setProductForm] = useState({
    categoryId: 0,
    name: '',
    sku: '',
    barcode: '',
    description: '',
    unit: '1 kg',
    priceRupees: '',
    mrpRupees: '',
    costRupees: '',
    gstRatePercent: '5',
    hsnCode: '',
    stockQty: '0',
    lowStockThreshold: '10',
    imageUrl: '',
    isFeatured: false,
    isBestseller: false,
  });

  // Category form
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');

  // POS Billing state
  const [posSearch, setPosSearch] = useState('');
  const [posCart, setPosCart] = useState<Array<{ product: Product; qty: number }>>([]);
  const [posCustomerName, setPosCustomerName] = useState('Walk-in Customer');
  const [posCustomerPhone, setPosCustomerPhone] = useState('');
  const [posDiscountRupees, setPosDiscountRupees] = useState('0');
  const [posPaymentMethod, setPosPaymentMethod] = useState<'cash' | 'card' | 'upi'>('cash');

  // Stock adjustment & Batch forms
  const [adjForm, setAdjForm] = useState({
    productId: 0,
    changeQty: '',
    reason: 'restock',
    notes: '',
  });
  const [batchForm, setBatchForm] = useState({
    productId: 0,
    batchCode: '',
    qty: '',
    costRupees: '',
    expiryDate: '',
  });

  // Supplier & PO forms
  const [supForm, setSupForm] = useState({
    name: '',
    contactPerson: '',
    phone: '',
    email: '',
    gstin: '',
    address: '',
  });
  const [poForm, setPoForm] = useState({
    supplierId: 0,
    invoiceNumber: '',
    productId: 0,
    qty: '10',
    unitCostRupees: '',
    batchCode: '',
    expiryDate: '',
    paidRupees: '0',
    receiveImmediately: true,
  });

  // Coupon form
  const [couponForm, setCouponForm] = useState({
    code: '',
    description: '',
    discountType: 'percent',
    discountValue: '10',
    minOrderRupees: '500',
    maxDiscountRupees: '150',
    usageLimit: '100',
    expiresAt: '2027-12-31',
  });

  // Expense form
  const [expForm, setExpForm] = useState({
    category: 'Utilities',
    description: '',
    amountRupees: '',
    expenseDate: new Date().toISOString().slice(0, 10),
    paymentMode: 'upi',
  });

  // Staff forms
  const [staffForm, setStaffForm] = useState({
    email: '',
    name: '',
    role: 'billing_staff',
    phone: '',
  });
  const [staffCredForm, setStaffCredForm] = useState({
    username: '',
    password: '',
    name: '',
    role: 'billing_staff',
  });

  // Settings form
  const [settingsForm, setSettingsForm] = useState({
    storeName: '',
    storeTagline: '',
    whatsappNumber: '',
    supportEmail: '',
    address: '',
    gstin: '',
    stateCode: '33',
    freeDeliveryThresholdRupees: '500',
    deliveryFeeRupees: '40',
    gstEnabled: true,
    loyaltyEarnRatePercent: '2',
  });

  // Report date filter
  const [reportDays, setReportDays] = useState<7 | 30 | 365>(30);

  async function fetchAdminAuthStatus() {
    try {
      const res = await fetch('/api/admin/auth/status');
      if (res.ok) {
        const data = await res.json();
        setAdminAuthStatus({
          needsFirstRunSetup: Boolean(data.needsFirstRunSetup),
          envConfigured: Boolean(data.envConfigured),
        });
      }
    } catch {
      // Ignore transient status lookup errors
    }
  }

  async function loadAdminData() {
    const tokenPresent = Boolean(getAdminSessionToken());
    if (!tokenPresent && !firebaseUser) {
      await fetchAdminAuthStatus();
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setAuthError('');
      const res = await authFetch('/api/admin/overview');
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401 && tokenPresent) {
          setAdminSessionToken(null);
          setHasPasswordSession(false);
          await fetchAdminAuthStatus();
        } else {
          setAuthError(data.error || 'Admin access denied.');
        }
        return;
      }
      setCurrentUser(data.currentUser);
      setCategories(data.categories ?? []);
      setProducts(data.products ?? []);
      setBatches(data.batches ?? []);
      setOrders(data.orders ?? []);
      setStockMovements(data.stockMovements ?? []);
      setSuppliers(data.suppliers ?? []);
      setPurchaseOrders(data.purchaseOrders ?? []);
      setCoupons(data.coupons ?? []);
      setReviews(data.reviews ?? []);
      setReturnsList(data.returns ?? []);
      setExpenses(data.expenses ?? []);
      setPosSales(data.posSales ?? []);
      setUsersList(data.users ?? []);
      setStaffInvites(data.staffInvites ?? []);
      setStaffCredentials(data.staffCredentials ?? []);
      setSettings(data.settings ?? null);
      setActivityLogs(data.activityLogs ?? []);

      if (data.categories?.[0]) {
        setProductForm((prev) => ({
          ...prev,
          categoryId: prev.categoryId || data.categories[0].id,
        }));
      }
      if (data.products?.[0]) {
        setAdjForm((prev) => ({ ...prev, productId: prev.productId || data.products[0].id }));
        setBatchForm((prev) => ({ ...prev, productId: prev.productId || data.products[0].id }));
        setPoForm((prev) => ({ ...prev, productId: prev.productId || data.products[0].id }));
      }
      if (data.suppliers?.[0]) {
        setPoForm((prev) => ({ ...prev, supplierId: prev.supplierId || data.suppliers[0].id }));
      }
      if (data.settings) {
        const s = data.settings as StoreSettings;
        setSettingsForm({
          storeName: s.storeName,
          storeTagline: s.storeTagline,
          whatsappNumber: s.whatsappNumber,
          supportEmail: s.supportEmail,
          address: s.address,
          gstin: s.gstin,
          stateCode: s.stateCode,
          freeDeliveryThresholdRupees: String(Math.round(s.freeDeliveryThresholdPaise / 100)),
          deliveryFeeRupees: String(Math.round(s.deliveryFeePaise / 100)),
          gstEnabled: s.gstEnabled,
          loyaltyEarnRatePercent: String(s.loyaltyEarnRatePercent),
        });
      }
    } catch {
      setAuthError('Failed to verify admin session.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (authReady) {
      loadAdminData();
    }
  }, [authReady, firebaseUser?.uid, hasPasswordSession]);

  async function handleAdminPasswordLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginErr('');
    setLoginBusy(true);
    try {
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: loginForm.username.trim(),
          password: loginForm.password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginErr(data.error || 'Invalid username or password.');
        return;
      }
      setAdminSessionToken(data.token);
      setHasPasswordSession(true);
      setLoginForm({ username: '', password: '' });
    } catch {
      setLoginErr('Unable to reach server for sign-in.');
    } finally {
      setLoginBusy(false);
    }
  }

  async function handleFirstRunAdminSetup(e: React.FormEvent) {
    e.preventDefault();
    setLoginErr('');
    if (setupForm.password !== setupForm.confirmPassword) {
      setLoginErr('Passwords do not match.');
      return;
    }
    setLoginBusy(true);
    try {
      const res = await fetch('/api/admin/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: setupForm.name.trim(),
          username: setupForm.username.trim(),
          password: setupForm.password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginErr(data.error || 'Could not create admin credentials.');
        await fetchAdminAuthStatus();
        return;
      }
      setAdminSessionToken(data.token);
      setHasPasswordSession(true);
      setAdminAuthStatus({ needsFirstRunSetup: false, envConfigured: false });
      setSetupForm({ name: 'Store Super Admin', username: 'admin', password: '', confirmPassword: '' });
    } catch {
      setLoginErr('Unable to reach server during setup.');
    } finally {
      setLoginBusy(false);
    }
  }

  async function handleAdminSignOut() {
    setAdminSessionToken(null);
    setHasPasswordSession(false);
    setCurrentUser(null);
    setAuthError('');
    setLoginErr('');
    await logOut();
    await fetchAdminAuthStatus();
  }

  async function handleProductImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadErr('');

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setUploadErr('Please select a JPEG, PNG, or WebP image file.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setUploadErr('Image file must be 2 MB or smaller.');
      return;
    }

    setUploadingImage(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(file);
      });

      const res = await authFetch('/api/admin/upload-image', {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, dataUrl }),
      });
      const data = await res.json();
      if (!res.ok) {
        setUploadErr(data.error || 'Image upload failed.');
        return;
      }
      setProductForm((prev) => ({ ...prev, imageUrl: data.imageUrl }));
      notifySuccess('Product image uploaded and ready to save.');
    } catch {
      setUploadErr('Failed to upload image.');
    } finally {
      setUploadingImage(false);
    }
  }

  function notifySuccess(msg: string) {
    setActionErr('');
    setActionMsg(msg);
  }
  function notifyError(msg: string) {
    setActionMsg('');
    setActionErr(msg);
  }

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const supplierMap = useMemo(() => new Map(suppliers.map((s) => [s.id, s])), [suppliers]);

  // Analytics & Profit calculations using real costPaise
  const analytics = useMemo(() => {
    const cutoff = Date.now() - reportDays * 86400000;
    const validOrders = orders.filter(
      (o) => o.status !== 'cancelled' && new Date(o.createdAt).getTime() >= cutoff,
    );
    const recentPos = posSales.filter((s) => new Date(s.createdAt).getTime() >= cutoff);
    const recentExpenses = expenses.filter(
      (e) => new Date(e.expenseDate).getTime() >= cutoff,
    );

    const onlineRevenue = validOrders.reduce((s, o) => s + o.totalPaise, 0);
    const posRevenue = recentPos.reduce((s, p) => s + p.totalPaise, 0);
    const totalRevenue = onlineRevenue + posRevenue;

    let totalCogs = 0;
    const productSalesQty = new Map<number, { name: string; qty: number; revenue: number }>();

    for (const o of validOrders) {
      for (const item of o.items) {
        totalCogs += item.costPaise * item.qty;
        const prev = productSalesQty.get(item.productId) ?? {
          name: item.productName,
          qty: 0,
          revenue: 0,
        };
        productSalesQty.set(item.productId, {
          name: item.productName,
          qty: prev.qty + item.qty,
          revenue: prev.revenue + item.lineTotalPaise,
        });
      }
    }
    for (const s of recentPos) {
      for (const item of s.items) {
        totalCogs += item.costPaise * item.qty;
        const prev = productSalesQty.get(item.productId) ?? {
          name: item.productName,
          qty: 0,
          revenue: 0,
        };
        productSalesQty.set(item.productId, {
          name: item.productName,
          qty: prev.qty + item.qty,
          revenue: prev.revenue + item.lineTotalPaise,
        });
      }
    }

    const totalExpenses = recentExpenses.reduce((s, e) => s + e.amountPaise, 0);
    const grossProfit = totalRevenue - totalCogs;
    const netProfit = grossProfit - totalExpenses;

    const pendingOrders = orders.filter(
      (o) => !['delivered', 'cancelled', 'delivery_failed'].includes(o.status),
    ).length;
    const completedOrders = orders.filter((o) => o.status === 'delivered').length;
    const cancelledOrders = orders.filter((o) => o.status === 'cancelled').length;
    const aov =
      validOrders.length + recentPos.length > 0
        ? Math.round(totalRevenue / (validOrders.length + recentPos.length))
        : 0;

    const lowStock = products.filter(
      (p) => p.stockQty > 0 && p.stockQty <= p.lowStockThreshold,
    );
    const outOfStock = products.filter((p) => p.stockQty <= 0);
    const inventoryCostValue = products.reduce((s, p) => s + p.costPaise * p.stockQty, 0);
    const inventoryRetailValue = products.reduce((s, p) => s + p.pricePaise * p.stockQty, 0);

    const bestSellers = Array.from(productSalesQty.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);

    return {
      onlineRevenue,
      posRevenue,
      totalRevenue,
      totalCogs,
      totalExpenses,
      grossProfit,
      netProfit,
      pendingOrders,
      completedOrders,
      cancelledOrders,
      aov,
      lowStock,
      outOfStock,
      inventoryCostValue,
      inventoryRetailValue,
      bestSellers,
    };
  }, [orders, posSales, expenses, products, reportDays]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.toLowerCase().includes(q)
      );
    });
  }, [orders, orderSearch, orderStatusFilter]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q),
    );
  }, [products, productSearch]);

  const posFilteredProducts = useMemo(() => {
    const q = posSearch.trim().toLowerCase();
    return products
      .filter(
        (p) =>
          p.isActive &&
          p.stockQty > 0 &&
          (!q ||
            p.name.toLowerCase().includes(q) ||
            p.sku.toLowerCase().includes(q) ||
            p.barcode.toLowerCase().includes(q)),
      )
      .slice(0, 12);
  }, [products, posSearch]);

  const posSubtotalPaise = posCart.reduce((s, i) => s + i.product.pricePaise * i.qty, 0);
  const posDiscountPaise = Math.min(
    posSubtotalPaise,
    Math.max(0, Math.round(Number(posDiscountRupees || 0) * 100)),
  );
  const posTotalPaise = Math.max(0, posSubtotalPaise - posDiscountPaise);

  function addPosItem(prod: Product) {
    setPosCart((prev) => {
      const existing = prev.find((c) => c.product.id === prod.id);
      if (existing) {
        if (existing.qty >= prod.stockQty) return prev;
        return prev.map((c) => (c.product.id === prod.id ? { ...c, qty: c.qty + 1 } : c));
      }
      return [...prev, { product: prod, qty: 1 }];
    });
  }

  async function submitPosSale() {
    if (posCart.length === 0) return;
    const res = await authFetch('/api/admin/pos/sales', {
      method: 'POST',
      body: JSON.stringify({
        customerName: posCustomerName,
        customerPhone: posCustomerPhone,
        paymentMethod: posPaymentMethod,
        discountPaise: posDiscountPaise,
        items: posCart.map((c) => ({ productId: c.product.id, qty: c.qty })),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      notifyError(data.error || 'POS billing failed.');
      return;
    }
    setPosCart([]);
    setPosDiscountRupees('0');
    setPosCustomerName('Walk-in Customer');
    setPosCustomerPhone('');
    setInvoicePos(data.sale);
    notifySuccess(`POS Bill ${data.sale.billNumber} completed.`);
    await loadAdminData();
  }

  async function saveProduct(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      categoryId: Number(productForm.categoryId),
      name: productForm.name,
      sku: productForm.sku,
      barcode: productForm.barcode,
      description: productForm.description,
      unit: productForm.unit,
      pricePaise: Math.round(Number(productForm.priceRupees) * 100),
      mrpPaise: Math.round(Number(productForm.mrpRupees || productForm.priceRupees) * 100),
      costPaise: Math.round(Number(productForm.costRupees || 0) * 100),
      gstRatePercent: Number(productForm.gstRatePercent),
      hsnCode: productForm.hsnCode,
      stockQty: Number(productForm.stockQty),
      lowStockThreshold: Number(productForm.lowStockThreshold),
      imageUrl: productForm.imageUrl,
      isFeatured: productForm.isFeatured,
      isBestseller: productForm.isBestseller,
    };

    const url = editingProductId
      ? `/api/admin/products/${editingProductId}`
      : '/api/admin/products';
    const method = editingProductId ? 'PUT' : 'POST';
    const res = await authFetch(url, { method, body: JSON.stringify(payload) });
    const data = await res.json();
    if (!res.ok) {
      notifyError(data.error || 'Failed to save product.');
      return;
    }
    notifySuccess(editingProductId ? 'Product updated.' : 'Product created.');
    setEditingProductId(null);
    setUploadErr('');
    setProductForm({
      categoryId: categories[0]?.id ?? 0,
      name: '',
      sku: '',
      barcode: '',
      description: '',
      unit: '1 kg',
      priceRupees: '',
      mrpRupees: '',
      costRupees: '',
      gstRatePercent: '5',
      hsnCode: '',
      stockQty: '0',
      lowStockThreshold: '10',
      imageUrl: '',
      isFeatured: false,
      isBestseller: false,
    });
    await loadAdminData();
  }

  async function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const rows = parseCsvText(text);
    const res = await authFetch('/api/admin/products/import-csv', {
      method: 'POST',
      body: JSON.stringify({ rows }),
    });
    const data = await res.json();
    if (!res.ok) {
      notifyError(data.error || 'CSV import failed.');
      return;
    }
    notifySuccess(`CSV imported: ${data.importedCount} added, ${data.skippedCount} skipped.`);
    await loadAdminData();
    e.target.value = '';
  }

  if (!authReady || loading) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center text-sm text-[#57534E]">
        Loading Saara Super Mart Admin Console...
      </div>
    );
  }

  if (!firebaseUser && !hasPasswordSession) {
    const needsSetup = Boolean(adminAuthStatus?.needsFirstRunSetup);
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E5E2DC] rounded-xl p-8 space-y-5">
          <div>
            <div className="text-xs font-medium text-[#57534E]">Saara Super Mart</div>
            <h1 className="font-display text-2xl font-semibold text-[#1A1916] mt-1">
              {needsSetup ? 'Set Up Store Admin Account' : 'Admin & Staff Sign-In'}
            </h1>
            <p className="text-xs text-[#57534E] mt-2 leading-relaxed">
              {needsSetup
                ? 'Create your primary administrator username and password to secure the store console. Only one first-run admin account can be claimed.'
                : 'Sign in with your store administrator username and password, or use an authorized staff Google account.'}
            </p>
          </div>

          {loginErr && (
            <div className="p-3 bg-red-50 border border-red-200 text-xs text-red-700 rounded-lg font-medium">
              {loginErr}
            </div>
          )}

          {needsSetup ? (
            <form onSubmit={handleFirstRunAdminSetup} className="space-y-3 text-xs">
              <div>
                <label className="block text-[#57534E] font-medium mb-1">Admin Display Name</label>
                <input
                  required
                  value={setupForm.name}
                  onChange={(e) => setSetupForm({ ...setupForm, name: e.target.value })}
                  placeholder="Store Super Admin"
                  className="w-full border border-[#E5E2DC] rounded-lg px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[#57534E] font-medium mb-1">Admin Username</label>
                <input
                  required
                  minLength={3}
                  maxLength={32}
                  value={setupForm.username}
                  onChange={(e) => setSetupForm({ ...setupForm, username: e.target.value })}
                  placeholder="admin"
                  autoComplete="username"
                  className="w-full border border-[#E5E2DC] rounded-lg px-3 py-2.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-[#57534E] font-medium mb-1">
                  Password (min. 8 characters)
                </label>
                <div className="relative">
                  <input
                    required
                    minLength={8}
                    type={showPassword ? 'text' : 'password'}
                    value={setupForm.password}
                    onChange={(e) => setSetupForm({ ...setupForm, password: e.target.value })}
                    placeholder="Choose a strong password"
                    autoComplete="new-password"
                    className="w-full border border-[#E5E2DC] rounded-lg px-3 py-2.5 pr-10 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#57534E] hover:text-[#1A1916]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-[#57534E] font-medium mb-1">Confirm Password</label>
                <input
                  required
                  minLength={8}
                  type={showPassword ? 'text' : 'password'}
                  value={setupForm.confirmPassword}
                  onChange={(e) => setSetupForm({ ...setupForm, confirmPassword: e.target.value })}
                  placeholder="Re-enter password"
                  autoComplete="new-password"
                  className="w-full border border-[#E5E2DC] rounded-lg px-3 py-2.5 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={loginBusy}
                className="w-full py-3 bg-[#14532D] text-white text-sm font-medium rounded-lg hover:bg-[#166534] disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                <KeyRound className="w-4 h-4" />
                {loginBusy ? 'Creating Admin Account...' : 'Create Admin Account & Sign In'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleAdminPasswordLogin} className="space-y-3 text-xs">
              <div>
                <label className="block text-[#57534E] font-medium mb-1">Username</label>
                <input
                  required
                  value={loginForm.username}
                  onChange={(e) => setLoginForm({ ...loginForm, username: e.target.value })}
                  placeholder="Enter admin or staff username"
                  autoComplete="username"
                  className="w-full border border-[#E5E2DC] rounded-lg px-3 py-2.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-[#57534E] font-medium mb-1">Password</label>
                <div className="relative">
                  <input
                    required
                    type={showPassword ? 'text' : 'password'}
                    value={loginForm.password}
                    onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                    placeholder="Enter password"
                    autoComplete="current-password"
                    className="w-full border border-[#E5E2DC] rounded-lg px-3 py-2.5 pr-10 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#57534E] hover:text-[#1A1916]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={loginBusy}
                className="w-full py-3 bg-[#14532D] text-white text-sm font-medium rounded-lg hover:bg-[#166534] disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                <Lock className="w-4 h-4" />
                {loginBusy ? 'Signing In...' : 'Sign In to Admin Console'}
              </button>
            </form>
          )}

          <div className="flex items-center gap-3 text-[11px] text-[#57534E]">
            <div className="flex-1 h-px bg-[#E5E2DC]" />
            <span>OR</span>
            <div className="flex-1 h-px bg-[#E5E2DC]" />
          </div>

          <button
            type="button"
            onClick={() => signInWithGoogle()}
            className="w-full py-2.5 border border-[#E5E2DC] text-[#1A1916] text-xs font-medium rounded-lg hover:bg-[#FAF9F6]"
          >
            Sign In with Authorized Google Account
          </button>
          <button
            type="button"
            onClick={onNavigateStore}
            className="w-full py-2.5 border border-[#E5E2DC] text-xs text-[#57534E] font-medium rounded-lg hover:bg-[#FAF9F6]"
          >
            Return to Customer Storefront
          </button>
        </div>
      </div>
    );
  }

  if (authError || !currentUser) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E5E2DC] rounded-xl p-8 space-y-4">
          <div className="inline-flex items-center gap-2 text-red-700 font-semibold text-sm">
            <Shield className="w-5 h-5" />
            Unauthorized Access
          </div>
          <p className="text-xs text-[#57534E] leading-relaxed">
            {authError ||
              'Your account does not have administrator or staff privileges for Saara Super Mart.'}{' '}
            {firebaseUser?.email && (
              <>
                Signed in as <span className="font-mono">{firebaseUser.email}</span>.
              </>
            )}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onNavigateStore}
              className="flex-1 py-2.5 bg-[#14532D] text-white text-xs font-medium rounded-lg"
            >
              Go to Storefront
            </button>
            <button
              type="button"
              onClick={() => handleAdminSignOut()}
              className="px-4 py-2.5 border border-[#E5E2DC] text-xs font-medium rounded-lg"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: AdminSection; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: 'Dashboard', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'pos', label: 'POS Billing', icon: <CreditCard className="w-4 h-4" /> },
    { id: 'orders', label: 'Orders', icon: <ShoppingCart className="w-4 h-4" /> },
    { id: 'delivery', label: 'Delivery', icon: <Truck className="w-4 h-4" /> },
    { id: 'products', label: 'Products', icon: <Package className="w-4 h-4" /> },
    { id: 'categories', label: 'Categories', icon: <FolderTree className="w-4 h-4" /> },
    { id: 'inventory', label: 'Inventory', icon: <Boxes className="w-4 h-4" /> },
    { id: 'stock_history', label: 'Stock History', icon: <ClipboardList className="w-4 h-4" /> },
    { id: 'suppliers', label: 'Suppliers', icon: <Users className="w-4 h-4" /> },
    { id: 'purchases', label: 'Purchases', icon: <Receipt className="w-4 h-4" /> },
    { id: 'customers', label: 'Customers', icon: <Users className="w-4 h-4" /> },
    { id: 'coupons', label: 'Coupons', icon: <Tag className="w-4 h-4" /> },
    { id: 'reviews', label: 'Reviews', icon: <ClipboardList className="w-4 h-4" /> },
    { id: 'returns', label: 'Returns', icon: <RotateCcw className="w-4 h-4" /> },
    { id: 'expenses', label: 'Expenses', icon: <Wallet className="w-4 h-4" /> },
    { id: 'reports', label: 'Sales & Profit', icon: <FileSpreadsheet className="w-4 h-4" /> },
    { id: 'employees', label: 'Employees', icon: <Shield className="w-4 h-4" /> },
    { id: 'settings', label: 'Settings', icon: <SettingsIcon className="w-4 h-4" /> },
    { id: 'logs', label: 'Activity Logs', icon: <ClipboardList className="w-4 h-4" /> },
  ];

  const deliveryStaff = usersList.filter(
    (u) => u.role === 'delivery_staff' || u.role === 'store_manager' || u.role === 'super_admin',
  );

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1A1916] flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="no-print lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-[#E5E2DC] flex flex-col shrink-0">
        <div className="px-5 py-4 border-b border-[#E5E2DC] flex items-center justify-between">
          <div>
            <div className="font-display text-lg font-bold text-[#1A1916]">Saara Admin</div>
            <div className="text-[11px] text-[#57534E] capitalize">
              {currentUser.role.replace(/_/g, ' ')}
            </div>
          </div>
          <button
            type="button"
            onClick={onNavigateStore}
            title="Storefront"
            className="p-2 text-[#57534E] hover:text-[#1A1916] border border-[#E5E2DC] rounded-lg"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        </div>

        <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-y-auto flex-1">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                setActionMsg('');
                setActionErr('');
              }}
              className={`flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                section === item.id
                  ? 'bg-[#14532D] text-white'
                  : 'text-[#57534E] hover:bg-[#F3F1EC] hover:text-[#1A1916]'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="p-4 border-t border-[#E5E2DC] text-xs space-y-2 hidden lg:block">
          <div className="truncate font-medium">{currentUser.name || currentUser.email}</div>
          <div className="truncate text-[11px] text-[#57534E]">{currentUser.email}</div>
          <button
            type="button"
            onClick={() => handleAdminSignOut()}
            className="w-full inline-flex items-center justify-center gap-2 py-2 border border-[#E5E2DC] rounded-lg hover:bg-[#FAF9F6]"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="no-print bg-white border-b border-[#E5E2DC] px-6 py-4 flex items-center justify-between gap-4">
          <div className="text-sm font-medium text-[#57534E]">
            Admin Console /{' '}
            <span className="text-[#1A1916] font-semibold capitalize">
              {section.replace(/_/g, ' ')}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadAdminData}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#E5E2DC] rounded-lg hover:bg-[#FAF9F6] whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            <button
              type="button"
              onClick={onNavigateStore}
              className="px-3 py-1.5 text-xs font-medium bg-[#F3F1EC] border border-[#E5E2DC] rounded-lg whitespace-nowrap shrink-0"
            >
              View Storefront
            </button>
          </div>
        </header>

        <main className="p-6 space-y-6 flex-1 overflow-x-hidden">
          {actionMsg && (
            <div className="p-3 bg-[#F3F1EC] border border-[#14532D]/30 text-xs text-[#14532D] rounded-lg font-medium">
              {actionMsg}
            </div>
          )}
          {actionErr && (
            <div className="p-3 bg-red-50 border border-red-200 text-xs text-red-700 rounded-lg font-medium">
              {actionErr}
            </div>
          )}

          {/* 1. DASHBOARD */}
          {section === 'dashboard' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h1 className="font-display text-2xl font-semibold">Operations Overview</h1>
                <div className="flex items-center gap-1 p-1 bg-[#F3F1EC] rounded-lg border border-[#E5E2DC]">
                  {([7, 30, 365] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setReportDays(d)}
                      className={`px-3 py-1 text-xs font-medium rounded-md ${
                        reportDays === d ? 'bg-white shadow-sm' : 'text-[#57534E]'
                      }`}
                    >
                      {d === 7 ? '7 Days' : d === 30 ? '30 Days' : '1 Year'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="p-5 bg-white border border-[#E5E2DC] rounded-xl">
                  <div className="text-xs text-[#57534E]">Total Sales ({reportDays}d)</div>
                  <div className="font-mono text-2xl font-semibold mt-1 tabular-nums">
                    {formatRupees(analytics.totalRevenue)}
                  </div>
                  <div className="text-[11px] text-[#57534E] mt-1 font-mono tabular-nums">
                    Online {formatRupees(analytics.onlineRevenue)} · POS{' '}
                    {formatRupees(analytics.posRevenue)}
                  </div>
                </div>
                <div className="p-5 bg-white border border-[#E5E2DC] rounded-xl">
                  <div className="text-xs text-[#57534E]">Net Profit (after COGS & Exp)</div>
                  <div className="font-mono text-2xl font-semibold mt-1 tabular-nums text-[#14532D]">
                    {formatRupees(analytics.netProfit)}
                  </div>
                  <div className="text-[11px] text-[#57534E] mt-1 font-mono tabular-nums">
                    Gross {formatRupees(analytics.grossProfit)} · Exp{' '}
                    {formatRupees(analytics.totalExpenses)}
                  </div>
                </div>
                <div className="p-5 bg-white border border-[#E5E2DC] rounded-xl">
                  <div className="text-xs text-[#57534E]">Order Pipeline</div>
                  <div className="font-mono text-2xl font-semibold mt-1 tabular-nums">
                    {analytics.pendingOrders} Pending
                  </div>
                  <div className="text-[11px] text-[#57534E] mt-1 tabular-nums">
                    {analytics.completedOrders} delivered · {analytics.cancelledOrders} cancelled ·
                    AOV {formatRupees(analytics.aov)}
                  </div>
                </div>
                <div className="p-5 bg-white border border-[#E5E2DC] rounded-xl">
                  <div className="text-xs text-[#57534E]">Inventory Valuation (Cost)</div>
                  <div className="font-mono text-2xl font-semibold mt-1 tabular-nums">
                    {formatRupees(analytics.inventoryCostValue)}
                  </div>
                  <div className="text-[11px] text-[#B45309] mt-1 tabular-nums">
                    {analytics.lowStock.length} low stock · {analytics.outOfStock.length} out of
                    stock
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="p-5 bg-white border border-[#E5E2DC] rounded-xl space-y-4">
                  <h2 className="text-sm font-semibold">Stock Alerts</h2>
                  {analytics.outOfStock.length === 0 && analytics.lowStock.length === 0 ? (
                    <p className="text-xs text-[#57534E]">All SKUs are adequately stocked.</p>
                  ) : (
                    <div className="divide-y divide-[#E5E2DC] text-xs">
                      {[...analytics.outOfStock, ...analytics.lowStock].slice(0, 8).map((p) => (
                        <div key={p.id} className="py-2.5 flex items-center justify-between">
                          <div>
                            <div className="font-medium">{p.name}</div>
                            <div className="text-[#57534E] font-mono">{p.sku}</div>
                          </div>
                          <span
                            className={`font-mono font-semibold tabular-nums ${
                              p.stockQty <= 0 ? 'text-red-700' : 'text-[#B45309]'
                            }`}
                          >
                            {p.stockQty <= 0 ? 'OUT OF STOCK' : `${p.stockQty} left`}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-5 bg-white border border-[#E5E2DC] rounded-xl space-y-4">
                  <h2 className="text-sm font-semibold">Top Performing Products</h2>
                  {analytics.bestSellers.length === 0 ? (
                    <p className="text-xs text-[#57534E]">
                      Sales data will appear here once orders or POS bills are recorded.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {analytics.bestSellers.map((item) => {
                        const maxRev = analytics.bestSellers[0]?.revenue || 1;
                        const pct = Math.max(8, Math.round((item.revenue / maxRev) * 100));
                        return (
                          <div key={item.name} className="space-y-1 text-xs">
                            <div className="flex justify-between">
                              <span className="font-medium truncate pr-4">{item.name}</span>
                              <span className="font-mono tabular-nums">
                                {item.qty} sold · {formatRupees(item.revenue)}
                              </span>
                            </div>
                            <div className="h-2 bg-[#F3F1EC] rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[#14532D]"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 2. POS BILLING */}
          {section === 'pos' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-4">
                <div className="p-5 bg-white border border-[#E5E2DC] rounded-xl space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-xl font-semibold">In-Store POS Billing</h2>
                    <span className="text-xs text-[#57534E]">Search by name, SKU, or barcode</span>
                  </div>
                  <input
                    type="search"
                    value={posSearch}
                    onChange={(e) => setPosSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const exact = products.find(
                          (p) =>
                            p.barcode === posSearch.trim() ||
                            p.sku.toLowerCase() === posSearch.trim().toLowerCase(),
                        );
                        if (exact && exact.stockQty > 0) {
                          addPosItem(exact);
                          setPosSearch('');
                        }
                      }
                    }}
                    placeholder="Scan barcode or type product name / SKU..."
                    className="w-full text-sm border border-[#E5E2DC] rounded-lg px-4 py-2.5"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {posFilteredProducts.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => addPosItem(p)}
                        className="p-3 text-left border border-[#E5E2DC] rounded-lg hover:bg-[#FAF9F6] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{p.name}</div>
                          <div className="text-[11px] text-[#57534E] font-mono">
                            {p.sku} · Stock: {p.stockQty}
                          </div>
                        </div>
                        <div className="font-mono text-xs font-semibold text-[#14532D] shrink-0 tabular-nums">
                          {formatRupees(p.pricePaise)}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-5 bg-white border border-[#E5E2DC] rounded-xl space-y-3">
                  <h3 className="text-sm font-semibold">Recent POS Bills</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E5E2DC] text-[#57534E]">
                        <tr>
                          <th className="py-2">Bill No</th>
                          <th className="py-2">Customer</th>
                          <th className="py-2">Mode</th>
                          <th className="py-2 text-right">Total</th>
                          <th className="py-2 text-right">Receipt</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E2DC]">
                        {posSales.slice(0, 8).map((sale) => (
                          <tr key={sale.id}>
                            <td className="py-2 font-mono">{sale.billNumber}</td>
                            <td className="py-2">{sale.customerName}</td>
                            <td className="py-2 uppercase">{sale.paymentMethod}</td>
                            <td className="py-2 text-right font-mono tabular-nums">
                              {formatRupees(sale.totalPaise)}
                            </td>
                            <td className="py-2 text-right">
                              <button
                                type="button"
                                onClick={() => setInvoicePos(sale)}
                                className="inline-flex items-center gap-1 text-[#14532D] font-medium"
                              >
                                <Printer className="w-3.5 h-3.5" /> Print
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5">
                <div className="p-5 bg-white border border-[#E5E2DC] rounded-xl space-y-4">
                  <h3 className="text-base font-semibold">Current Bill</h3>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <input
                      value={posCustomerName}
                      onChange={(e) => setPosCustomerName(e.target.value)}
                      placeholder="Customer Name"
                      className="border border-[#E5E2DC] rounded-lg px-3 py-2"
                    />
                    <input
                      value={posCustomerPhone}
                      onChange={(e) => setPosCustomerPhone(e.target.value)}
                      placeholder="Phone (optional)"
                      className="border border-[#E5E2DC] rounded-lg px-3 py-2"
                    />
                  </div>

                  {posCart.length === 0 ? (
                    <div className="py-10 text-center text-xs text-[#57534E] border border-dashed border-[#E5E2DC] rounded-lg">
                      Select products on the left to add to bill.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#E5E2DC] text-xs">
                      {posCart.map((c) => (
                        <div key={c.product.id} className="py-2.5 flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="font-medium truncate">{c.product.name}</div>
                            <div className="text-[11px] text-[#57534E] font-mono tabular-nums">
                              {formatRupees(c.product.pricePaise)} × {c.qty}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setPosCart((prev) =>
                                  prev
                                    .map((x) =>
                                      x.product.id === c.product.id ? { ...x, qty: x.qty - 1 } : x,
                                    )
                                    .filter((x) => x.qty > 0),
                                )
                              }
                              className="px-2 py-1 border border-[#E5E2DC] rounded"
                            >
                              -
                            </button>
                            <span className="font-mono w-5 text-center tabular-nums">{c.qty}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setPosCart((prev) =>
                                  prev.map((x) =>
                                    x.product.id === c.product.id && x.qty < x.product.stockQty
                                      ? { ...x, qty: x.qty + 1 }
                                      : x,
                                  ),
                                )
                              }
                              className="px-2 py-1 border border-[#E5E2DC] rounded"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="text-[#57534E]">Discount (₹)</label>
                      <input
                        type="number"
                        min="0"
                        value={posDiscountRupees}
                        onChange={(e) => setPosDiscountRupees(e.target.value)}
                        className="w-full mt-1 border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[#57534E]">Payment Method</label>
                      <select
                        value={posPaymentMethod}
                        onChange={(e) =>
                          setPosPaymentMethod(e.target.value as 'cash' | 'card' | 'upi')
                        }
                        className="w-full mt-1 border border-[#E5E2DC] rounded-lg px-3 py-2 bg-white"
                      >
                        <option value="cash">Cash</option>
                        <option value="upi">UPI</option>
                        <option value="card">Card</option>
                      </select>
                    </div>
                  </div>

                  <div className="p-3.5 bg-[#FAF9F6] border border-[#E5E2DC] rounded-lg space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span>Subtotal</span>
                      <span className="font-mono tabular-nums">
                        {formatRupees(posSubtotalPaise)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Discount</span>
                      <span className="font-mono tabular-nums">
                        -{formatRupees(posDiscountPaise)}
                      </span>
                    </div>
                    <div className="flex justify-between font-semibold text-sm pt-1.5 border-t border-[#E5E2DC]">
                      <span>Net Total (incl. GST)</span>
                      <span className="font-mono tabular-nums">{formatRupees(posTotalPaise)}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={posCart.length === 0}
                    onClick={submitPosSale}
                    className="w-full py-3 bg-[#14532D] text-white text-sm font-medium rounded-lg hover:bg-[#166534] disabled:opacity-50"
                  >
                    Complete POS Sale & Print Receipt
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 3. ORDERS & 4. DELIVERY */}
          {(section === 'orders' || section === 'delivery') && (
            <div className="p-5 bg-white border border-[#E5E2DC] rounded-xl space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="font-display text-xl font-semibold">
                  {section === 'delivery' ? 'Delivery Dispatch & Tracking' : 'Online Orders'}
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="search"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Search order # / name / phone"
                    className="text-xs border border-[#E5E2DC] rounded-lg px-3 py-2"
                  />
                  <select
                    value={orderStatusFilter}
                    onChange={(e) => setOrderStatusFilter(e.target.value)}
                    className="text-xs border border-[#E5E2DC] rounded-lg px-3 py-2 bg-white"
                  >
                    <option value="all">All Statuses</option>
                    {[
                      'pending',
                      'confirmed',
                      'preparing',
                      'ready_for_dispatch',
                      'out_for_delivery',
                      'delivered',
                      'cancelled',
                      'delivery_failed',
                    ].map((st) => (
                      <option key={st} value={st}>
                        {st.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsv(
                        'saara-orders.csv',
                        ['Order Number', 'Customer', 'Phone', 'Type', 'Status', 'Total INR', 'Date'],
                        filteredOrders.map((o) => [
                          o.orderNumber,
                          o.customerName,
                          o.customerPhone,
                          o.deliveryType,
                          o.status,
                          (o.totalPaise / 100).toFixed(2),
                          o.createdAt,
                        ]),
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#E5E2DC] rounded-lg hover:bg-[#FAF9F6]"
                  >
                    <Download className="w-3.5 h-3.5" /> Export CSV
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E5E2DC] text-[#57534E]">
                    <tr>
                      <th className="py-2.5 pr-3">Order</th>
                      <th className="py-2.5 pr-3">Customer</th>
                      <th className="py-2.5 pr-3">Fulfillment</th>
                      <th className="py-2.5 pr-3">Status</th>
                      {section === 'delivery' && <th className="py-2.5 pr-3">Assigned Staff</th>}
                      <th className="py-2.5 pr-3 text-right">Total</th>
                      <th className="py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E2DC]">
                    {filteredOrders.map((o) => (
                      <tr key={o.id}>
                        <td className="py-3 pr-3">
                          <div className="font-mono font-semibold">{o.orderNumber}</div>
                          <div className="text-[11px] text-[#57534E]">
                            {new Date(o.createdAt).toLocaleDateString('en-IN')}
                          </div>
                        </td>
                        <td className="py-3 pr-3">
                          <div className="font-medium">{o.customerName}</div>
                          <div className="text-[11px] text-[#57534E]">{o.customerPhone}</div>
                        </td>
                        <td className="py-3 pr-3 max-w-[200px]">
                          <div className="capitalize">{o.deliveryType}</div>
                          <div className="text-[11px] text-[#57534E] truncate">
                            {o.deliveryAddress}
                          </div>
                        </td>
                        <td className="py-3 pr-3">
                          <select
                            value={o.status}
                            onChange={async (e) => {
                              const res = await authFetch(`/api/admin/orders/${o.id}/status`, {
                                method: 'PUT',
                                body: JSON.stringify({ status: e.target.value }),
                              });
                              if (res.ok) {
                                notifySuccess(`Order ${o.orderNumber} updated.`);
                                await loadAdminData();
                              }
                            }}
                            className="border border-[#E5E2DC] rounded-md px-2 py-1 bg-white text-xs"
                          >
                            {[
                              'pending',
                              'confirmed',
                              'preparing',
                              'ready_for_dispatch',
                              'out_for_delivery',
                              'delivered',
                              'cancelled',
                              'delivery_failed',
                            ].map((st) => (
                              <option key={st} value={st}>
                                {st.replace(/_/g, ' ')}
                              </option>
                            ))}
                          </select>
                        </td>
                        {section === 'delivery' && (
                          <td className="py-3 pr-3">
                            <select
                              value={o.assignedStaffId ?? ''}
                              onChange={async (e) => {
                                const res = await authFetch(`/api/admin/orders/${o.id}/status`, {
                                  method: 'PUT',
                                  body: JSON.stringify({
                                    status: o.status,
                                    assignedStaffId: Number(e.target.value),
                                  }),
                                });
                                if (res.ok) {
                                  notifySuccess(`Delivery staff assigned to ${o.orderNumber}.`);
                                  await loadAdminData();
                                }
                              }}
                              className="border border-[#E5E2DC] rounded-md px-2 py-1 bg-white text-xs"
                            >
                              <option value="">Unassigned</option>
                              {deliveryStaff.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name || s.email}
                                </option>
                              ))}
                            </select>
                          </td>
                        )}
                        <td className="py-3 pr-3 text-right font-mono font-semibold tabular-nums">
                          {formatRupees(o.totalPaise)}
                        </td>
                        <td className="py-3 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setInvoiceOrder(o)}
                            className="text-[#14532D] font-medium hover:underline"
                          >
                            Invoice
                          </button>
                          <a
                            href={buildWhatsAppSupportUrl(
                              o.customerPhone,
                              `Hello ${o.customerName}, update for your Saara Super Mart order ${o.orderNumber}: status is ${o.status.replace(/_/g, ' ')}.`,
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#57534E] hover:text-[#1A1916]"
                          >
                            WhatsApp
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 5. PRODUCTS */}
          {section === 'products' && (
            <div className="space-y-6">
              <form
                onSubmit={saveProduct}
                className="p-5 bg-white border border-[#E5E2DC] rounded-xl space-y-4 text-xs"
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-semibold">
                    {editingProductId ? 'Edit Product' : 'Add New Product'}
                  </h2>
                  {editingProductId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingProductId(null);
                        setUploadErr('');
                        setProductForm({
                          categoryId: categories[0]?.id ?? 0,
                          name: '',
                          sku: '',
                          barcode: '',
                          description: '',
                          unit: '1 kg',
                          priceRupees: '',
                          mrpRupees: '',
                          costRupees: '',
                          gstRatePercent: '5',
                          hsnCode: '',
                          stockQty: '0',
                          lowStockThreshold: '10',
                          imageUrl: '',
                          isFeatured: false,
                          isBestseller: false,
                        });
                      }}
                      className="text-[#57534E] underline"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <input
                    required
                    value={productForm.name}
                    onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                    placeholder="Product Name"
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2"
                  />
                  <input
                    required
                    disabled={Boolean(editingProductId)}
                    value={productForm.sku}
                    onChange={(e) =>
                      setProductForm({ ...productForm, sku: e.target.value.toUpperCase() })
                    }
                    placeholder="SKU (e.g. SSM-GRN-209)"
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                  />
                  <input
                    value={productForm.barcode}
                    onChange={(e) => setProductForm({ ...productForm, barcode: e.target.value })}
                    placeholder="Barcode"
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                  />
                  <select
                    value={productForm.categoryId}
                    onChange={(e) =>
                      setProductForm({ ...productForm, categoryId: Number(e.target.value) })
                    }
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2 bg-white"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
                  <input
                    required
                    type="number"
                    step="0.01"
                    value={productForm.priceRupees}
                    onChange={(e) =>
                      setProductForm({ ...productForm, priceRupees: e.target.value })
                    }
                    placeholder="Selling ₹"
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                  />
                  <input
                    type="number"
                    step="0.01"
                    value={productForm.mrpRupees}
                    onChange={(e) =>
                      setProductForm({ ...productForm, mrpRupees: e.target.value })
                    }
                    placeholder="MRP ₹"
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                  />
                  <input
                    type="number"
                    step="0.01"
                    value={productForm.costRupees}
                    onChange={(e) =>
                      setProductForm({ ...productForm, costRupees: e.target.value })
                    }
                    placeholder="Cost ₹"
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                  />
                  <input
                    value={productForm.unit}
                    onChange={(e) => setProductForm({ ...productForm, unit: e.target.value })}
                    placeholder="Unit (1 kg)"
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2"
                  />
                  <select
                    value={productForm.gstRatePercent}
                    onChange={(e) =>
                      setProductForm({ ...productForm, gstRatePercent: e.target.value })
                    }
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2 bg-white"
                  >
                    <option value="0">GST 0%</option>
                    <option value="5">GST 5%</option>
                    <option value="12">GST 12%</option>
                    <option value="18">GST 18%</option>
                  </select>
                  {!editingProductId ? (
                    <input
                      type="number"
                      value={productForm.stockQty}
                      onChange={(e) =>
                        setProductForm({ ...productForm, stockQty: e.target.value })
                      }
                      placeholder="Initial Stock"
                      className="border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                    />
                  ) : (
                    <div className="flex items-center justify-between gap-2 border border-[#E5E2DC] rounded-lg px-3 py-2 bg-[#FAF9F6]">
                      <span className="font-mono text-[#57534E] tabular-nums">
                        Stock: {productForm.stockQty}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAdjForm((prev) => ({
                            ...prev,
                            productId: editingProductId,
                          }));
                          setBatchForm((prev) => ({
                            ...prev,
                            productId: editingProductId,
                          }));
                          setSection('inventory');
                        }}
                        className="text-[#14532D] font-semibold hover:underline whitespace-nowrap"
                      >
                        + Add Stock
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-3">
                  <input
                    value={productForm.description}
                    onChange={(e) =>
                      setProductForm({ ...productForm, description: e.target.value })
                    }
                    placeholder="Short product description"
                    className="w-full border border-[#E5E2DC] rounded-lg px-3 py-2"
                  />

                  <div className="p-3.5 bg-[#FAF9F6] border border-[#E5E2DC] rounded-lg flex flex-col sm:flex-row sm:items-center gap-4">
                    <ProductImage
                      src={productForm.imageUrl}
                      alt={productForm.name || 'Product preview'}
                      className="w-20 h-20 object-cover rounded-lg border border-[#E5E2DC] shrink-0"
                    />
                    <div className="flex-1 space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-[#E5E2DC] rounded-lg font-medium cursor-pointer hover:bg-[#F3F1EC] whitespace-nowrap shrink-0">
                          <ImageIcon className="w-3.5 h-3.5 text-[#14532D]" />
                          {uploadingImage ? 'Uploading Image...' : 'Upload Product Photo'}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            disabled={uploadingImage}
                            onChange={handleProductImageUpload}
                            className="hidden"
                          />
                        </label>
                        {productForm.imageUrl && (
                          <button
                            type="button"
                            onClick={() => setProductForm({ ...productForm, imageUrl: '' })}
                            className="inline-flex items-center gap-1 px-2.5 py-2 border border-[#E5E2DC] bg-white rounded-lg text-[#57534E] hover:text-red-700 whitespace-nowrap shrink-0"
                          >
                            <X className="w-3.5 h-3.5" /> Clear
                          </button>
                        )}
                        <span className="text-[11px] text-[#57534E]">
                          JPEG, PNG, or WebP (max 2 MB) — stored for storefront & catalog
                        </span>
                      </div>
                      {uploadErr && <div className="text-[11px] text-red-700 font-medium">{uploadErr}</div>}
                      <input
                        value={productForm.imageUrl}
                        onChange={(e) => setProductForm({ ...productForm, imageUrl: e.target.value })}
                        placeholder="Stored image path (e.g. /api/images/1) or image URL"
                        className="w-full border border-[#E5E2DC] bg-white rounded-lg px-3 py-1.5 font-mono text-[11px]"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-4">
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={productForm.isFeatured}
                        onChange={(e) =>
                          setProductForm({ ...productForm, isFeatured: e.target.checked })
                        }
                      />
                      Featured
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={productForm.isBestseller}
                        onChange={(e) =>
                          setProductForm({ ...productForm, isBestseller: e.target.checked })
                        }
                      />
                      Bestseller
                    </label>
                  </div>
                  <button
                    type="submit"
                    className="px-5 py-2.5 bg-[#14532D] text-white font-medium rounded-lg"
                  >
                    {editingProductId ? 'Save Changes' : 'Create Product'}
                  </button>
                </div>
              </form>

              <div className="p-5 bg-white border border-[#E5E2DC] rounded-xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <input
                    type="search"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Search products, SKU, barcode..."
                    className="text-xs border border-[#E5E2DC] rounded-lg px-3 py-2 w-64"
                  />
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#E5E2DC] rounded-lg cursor-pointer hover:bg-[#FAF9F6]">
                      <Upload className="w-3.5 h-3.5" />
                      Import CSV
                      <input
                        type="file"
                        accept=".csv"
                        onChange={handleCsvUpload}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        downloadCsv(
                          'saara-products.csv',
                          ['sku', 'name', 'category', 'unit', 'price', 'mrp', 'cost', 'gstRatePercent', 'stockQty'],
                          products.map((p) => [
                            p.sku,
                            p.name,
                            categoryMap.get(p.categoryId)?.name ?? '',
                            p.unit,
                            (p.pricePaise / 100).toFixed(2),
                            (p.mrpPaise / 100).toFixed(2),
                            (p.costPaise / 100).toFixed(2),
                            p.gstRatePercent,
                            p.stockQty,
                          ]),
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#E5E2DC] rounded-lg hover:bg-[#FAF9F6]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export CSV
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E5E2DC] text-[#57534E]">
                      <tr>
                        <th className="py-2 pr-3">Product</th>
                        <th className="py-2 pr-3">SKU</th>
                        <th className="py-2 pr-3">Category</th>
                        <th className="py-2 pr-3 text-right">Price</th>
                        <th className="py-2 pr-3 text-right">Stock</th>
                        <th className="py-2 pr-3">Active</th>
                        <th className="py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E2DC]">
                      {filteredProducts.map((p) => (
                        <tr key={p.id}>
                          <td className="py-2.5 pr-3">
                            <div className="flex items-center gap-3">
                              <ProductImage
                                src={p.imageUrl}
                                alt={p.name}
                                className="w-10 h-10 object-cover rounded-md border border-[#E5E2DC] shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="font-medium truncate max-w-[220px]">{p.name}</div>
                                <div className="text-[11px] text-[#57534E]">{p.unit}</div>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 pr-3 font-mono">{p.sku}</td>
                          <td className="py-2.5 pr-3">{categoryMap.get(p.categoryId)?.name}</td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                            {formatRupees(p.pricePaise)}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                            {p.stockQty}
                          </td>
                          <td className="py-2.5 pr-3">
                            <button
                              type="button"
                              onClick={async () => {
                                await authFetch(`/api/admin/products/${p.id}`, {
                                  method: 'PUT',
                                  body: JSON.stringify({ isActive: !p.isActive }),
                                });
                                await loadAdminData();
                              }}
                              className={`text-xs font-medium ${
                                p.isActive ? 'text-[#14532D]' : 'text-[#78716C]'
                              }`}
                            >
                              {p.isActive ? 'Active' : 'Hidden'}
                            </button>
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap space-x-3">
                            <button
                              type="button"
                              onClick={() => {
                                setAdjForm((prev) => ({ ...prev, productId: p.id }));
                                setBatchForm((prev) => ({ ...prev, productId: p.id }));
                                setSection('inventory');
                              }}
                              className="text-[#14532D] font-medium hover:underline"
                            >
                              + Stock
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingProductId(p.id);
                                setProductForm({
                                  categoryId: p.categoryId,
                                  name: p.name,
                                  sku: p.sku,
                                  barcode: p.barcode,
                                  description: p.description,
                                  unit: p.unit,
                                  priceRupees: String(p.pricePaise / 100),
                                  mrpRupees: String(p.mrpPaise / 100),
                                  costRupees: String(p.costPaise / 100),
                                  gstRatePercent: String(p.gstRatePercent),
                                  hsnCode: p.hsnCode,
                                  stockQty: String(p.stockQty),
                                  lowStockThreshold: String(p.lowStockThreshold),
                                  imageUrl: p.imageUrl,
                                  isFeatured: p.isFeatured,
                                  isBestseller: p.isBestseller,
                                });
                              }}
                              className="text-[#57534E] font-medium hover:text-[#1A1916] hover:underline"
                            >
                              Edit
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 6. CATEGORIES */}
          {section === 'categories' && (
            <div className="space-y-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await authFetch('/api/admin/categories', {
                    method: 'POST',
                    body: JSON.stringify({ name: catName, description: catDesc }),
                  });
                  if (res.ok) {
                    setCatName('');
                    setCatDesc('');
                    notifySuccess('Category created.');
                    await loadAdminData();
                  }
                }}
                className="p-5 bg-white border border-[#E5E2DC] rounded-xl flex flex-col sm:flex-row gap-3 text-xs"
              >
                <input
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="Category Name"
                  className="border border-[#E5E2DC] rounded-lg px-3 py-2 flex-1"
                />
                <input
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  placeholder="Description"
                  className="border border-[#E5E2DC] rounded-lg px-3 py-2 flex-1"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#14532D] text-white font-medium rounded-lg whitespace-nowrap"
                >
                  Add Category
                </button>
              </form>

              <div className="bg-white border border-[#E5E2DC] rounded-xl divide-y divide-[#E5E2DC] text-xs">
                {categories.map((c) => (
                  <div key={c.id} className="p-4 flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-sm">{c.name}</div>
                      <div className="text-[#57534E]">{c.description}</div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await authFetch(`/api/admin/categories/${c.id}`, {
                          method: 'PUT',
                          body: JSON.stringify({
                            name: c.name,
                            description: c.description,
                            isActive: !c.isActive,
                          }),
                        });
                        await loadAdminData();
                      }}
                      className="px-3 py-1.5 border border-[#E5E2DC] rounded-lg"
                    >
                      {c.isActive ? 'Active' : 'Disabled'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 7. INVENTORY & BATCHES */}
          {section === 'inventory' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const res = await authFetch('/api/admin/inventory/adjust', {
                      method: 'POST',
                      body: JSON.stringify({
                        productId: Number(adjForm.productId),
                        changeQty: Number(adjForm.changeQty),
                        reason: adjForm.reason,
                        notes: adjForm.notes,
                      }),
                    });
                    const data = await res.json();
                    if (!res.ok) {
                      notifyError(data.error || 'Adjustment failed.');
                      return;
                    }
                    setAdjForm({ ...adjForm, changeQty: '', notes: '' });
                    notifySuccess('Stock updated.');
                    await loadAdminData();
                  }}
                  className="p-5 bg-white border border-[#E5E2DC] rounded-xl space-y-3 text-xs"
                >
                  <h3 className="text-sm font-semibold">Manual Stock Adjustment</h3>
                  <select
                    value={adjForm.productId}
                    onChange={(e) => setAdjForm({ ...adjForm, productId: Number(e.target.value) })}
                    className="w-full border border-[#E5E2DC] rounded-lg px-3 py-2 bg-white"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (Current: {p.stockQty})
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      required
                      type="number"
                      value={adjForm.changeQty}
                      onChange={(e) => setAdjForm({ ...adjForm, changeQty: e.target.value })}
                      placeholder="Delta (+20 or -5)"
                      className="border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                    />
                    <select
                      value={adjForm.reason}
                      onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })}
                      className="border border-[#E5E2DC] rounded-lg px-3 py-2 bg-white"
                    >
                      <option value="restock">Restock</option>
                      <option value="manual_adjustment">Audit Adjustment</option>
                      <option value="damaged_writeoff">Damaged Write-Off</option>
                    </select>
                  </div>
                  <input
                    value={adjForm.notes}
                    onChange={(e) => setAdjForm({ ...adjForm, notes: e.target.value })}
                    placeholder="Notes"
                    className="w-full border border-[#E5E2DC] rounded-lg px-3 py-2"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#14532D] text-white font-medium rounded-lg"
                  >
                    Apply Adjustment
                  </button>
                </form>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const res = await authFetch('/api/admin/inventory/batches', {
                      method: 'POST',
                      body: JSON.stringify({
                        productId: Number(batchForm.productId),
                        batchCode: batchForm.batchCode,
                        qty: Number(batchForm.qty),
                        costPaise: Math.round(Number(batchForm.costRupees || 0) * 100),
                        expiryDate: batchForm.expiryDate,
                      }),
                    });
                    if (res.ok) {
                      setBatchForm({
                        ...batchForm,
                        batchCode: '',
                        qty: '',
                        costRupees: '',
                        expiryDate: '',
                      });
                      notifySuccess('Batch recorded and stock incremented.');
                      await loadAdminData();
                    }
                  }}
                  className="p-5 bg-white border border-[#E5E2DC] rounded-xl space-y-3 text-xs"
                >
                  <h3 className="text-sm font-semibold">Receive New Batch & Expiry</h3>
                  <select
                    value={batchForm.productId}
                    onChange={(e) =>
                      setBatchForm({ ...batchForm, productId: Number(e.target.value) })
                    }
                    className="w-full border border-[#E5E2DC] rounded-lg px-3 py-2 bg-white"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      required
                      value={batchForm.batchCode}
                      onChange={(e) => setBatchForm({ ...batchForm, batchCode: e.target.value })}
                      placeholder="Batch Code"
                      className="border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                    />
                    <input
                      required
                      type="number"
                      min="1"
                      value={batchForm.qty}
                      onChange={(e) => setBatchForm({ ...batchForm, qty: e.target.value })}
                      placeholder="Qty"
                      className="border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      step="0.01"
                      value={batchForm.costRupees}
                      onChange={(e) => setBatchForm({ ...batchForm, costRupees: e.target.value })}
                      placeholder="Unit Cost ₹"
                      className="border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                    />
                    <input
                      type="date"
                      value={batchForm.expiryDate}
                      onChange={(e) => setBatchForm({ ...batchForm, expiryDate: e.target.value })}
                      className="border border-[#E5E2DC] rounded-lg px-3 py-2"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#14532D] text-white font-medium rounded-lg"
                  >
                    Add Batch
                  </button>
                </form>
              </div>

              <div className="p-5 bg-white border border-[#E5E2DC] rounded-xl space-y-3 text-xs">
                <h3 className="text-sm font-semibold">Batch & Expiry Watchlist</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="border-b border-[#E5E2DC] text-[#57534E]">
                      <tr>
                        <th className="py-2">Product</th>
                        <th className="py-2">Batch</th>
                        <th className="py-2 text-right">Qty</th>
                        <th className="py-2 text-right">Expiry Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E2DC]">
                      {batches.map((b) => {
                        const soon =
                          b.expiryDate &&
                          new Date(b.expiryDate).getTime() - Date.now() < 21 * 86400000;
                        return (
                          <tr key={b.id}>
                            <td className="py-2 font-medium">
                              {productMap.get(b.productId)?.name ?? `#${b.productId}`}
                            </td>
                            <td className="py-2 font-mono">{b.batchCode}</td>
                            <td className="py-2 text-right font-mono tabular-nums">{b.qty}</td>
                            <td
                              className={`py-2 text-right font-mono ${
                                soon ? 'text-[#B45309] font-semibold' : ''
                              }`}
                            >
                              {b.expiryDate || 'N/A'}
                              {soon ? ' (Expiring Soon)' : ''}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 8. STOCK HISTORY */}
          {section === 'stock_history' && (
            <div className="p-5 bg-white border border-[#E5E2DC] rounded-xl space-y-4 text-xs">
              <h2 className="font-display text-lg font-semibold">Stock Movement Audit</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="border-b border-[#E5E2DC] text-[#57534E]">
                    <tr>
                      <th className="py-2">Date</th>
                      <th className="py-2">Product</th>
                      <th className="py-2">Reason</th>
                      <th className="py-2">Reference</th>
                      <th className="py-2 text-right">Delta</th>
                      <th className="py-2 text-right">New Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E2DC]">
                    {stockMovements.map((m) => (
                      <tr key={m.id}>
                        <td className="py-2 text-[#57534E]">
                          {new Date(m.createdAt).toLocaleString('en-IN')}
                        </td>
                        <td className="py-2 font-medium">
                          {productMap.get(m.productId)?.name ?? `#${m.productId}`}
                        </td>
                        <td className="py-2 capitalize">{m.reason.replace(/_/g, ' ')}</td>
                        <td className="py-2 font-mono">{m.referenceId}</td>
                        <td
                          className={`py-2 text-right font-mono font-semibold tabular-nums ${
                            m.changeQty >= 0 ? 'text-[#14532D]' : 'text-red-700'
                          }`}
                        >
                          {m.changeQty >= 0 ? `+${m.changeQty}` : m.changeQty}
                        </td>
                        <td className="py-2 text-right font-mono tabular-nums">{m.newQty}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 9. SUPPLIERS */}
          {section === 'suppliers' && (
            <div className="space-y-6 text-xs">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await authFetch('/api/admin/suppliers', {
                    method: 'POST',
                    body: JSON.stringify(supForm),
                  });
                  if (res.ok) {
                    setSupForm({
                      name: '',
                      contactPerson: '',
                      phone: '',
                      email: '',
                      gstin: '',
                      address: '',
                    });
                    notifySuccess('Supplier registered.');
                    await loadAdminData();
                  }
                }}
                className="p-5 bg-white border border-[#E5E2DC] rounded-xl space-y-3"
              >
                <h3 className="text-sm font-semibold">Register Supplier</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    required
                    value={supForm.name}
                    onChange={(e) => setSupForm({ ...supForm, name: e.target.value })}
                    placeholder="Supplier Name"
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2"
                  />
                  <input
                    value={supForm.contactPerson}
                    onChange={(e) => setSupForm({ ...supForm, contactPerson: e.target.value })}
                    placeholder="Contact Person"
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2"
                  />
                  <input
                    required
                    value={supForm.phone}
                    onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })}
                    placeholder="Phone"
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    value={supForm.email}
                    onChange={(e) => setSupForm({ ...supForm, email: e.target.value })}
                    placeholder="Email"
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2"
                  />
                  <input
                    value={supForm.gstin}
                    onChange={(e) => setSupForm({ ...supForm, gstin: e.target.value })}
                    placeholder="GSTIN"
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                  />
                  <input
                    value={supForm.address}
                    onChange={(e) => setSupForm({ ...supForm, address: e.target.value })}
                    placeholder="Address"
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#14532D] text-white font-medium rounded-lg"
                >
                  Save Supplier
                </button>
              </form>

              <div className="bg-white border border-[#E5E2DC] rounded-xl divide-y divide-[#E5E2DC]">
                {suppliers.map((s) => (
                  <div key={s.id} className="p-4 flex justify-between items-center">
                    <div>
                      <div className="font-semibold text-sm">{s.name}</div>
                      <div className="text-[#57534E]">
                        {s.contactPerson} · {s.phone} · GSTIN: {s.gstin || 'N/A'}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[#57534E]">Outstanding Balance</div>
                      <div className="font-mono font-semibold tabular-nums">
                        {formatRupees(s.outstandingPaise)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 10. PURCHASES */}
          {section === 'purchases' && (
            <div className="space-y-6 text-xs">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await authFetch('/api/admin/purchase-orders', {
                    method: 'POST',
                    body: JSON.stringify({
                      supplierId: Number(poForm.supplierId),
                      invoiceNumber: poForm.invoiceNumber,
                      paidPaise: Math.round(Number(poForm.paidRupees || 0) * 100),
                      receiveImmediately: poForm.receiveImmediately,
                      items: [
                        {
                          productId: Number(poForm.productId),
                          qty: Number(poForm.qty),
                          unitCostPaise: Math.round(Number(poForm.unitCostRupees) * 100),
                          batchCode: poForm.batchCode,
                          expiryDate: poForm.expiryDate,
                        },
                      ],
                    }),
                  });
                  const data = await res.json();
                  if (!res.ok) {
                    notifyError(data.error || 'Failed to create PO.');
                    return;
                  }
                  notifySuccess(`Purchase Order ${data.purchaseOrder.poNumber} recorded.`);
                  await loadAdminData();
                }}
                className="p-5 bg-white border border-[#E5E2DC] rounded-xl space-y-3"
              >
                <h3 className="text-sm font-semibold">Record Supplier Purchase Order</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    value={poForm.supplierId}
                    onChange={(e) => setPoForm({ ...poForm, supplierId: Number(e.target.value) })}
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2 bg-white"
                  >
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={poForm.productId}
                    onChange={(e) => setPoForm({ ...poForm, productId: Number(e.target.value) })}
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2 bg-white"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <input
                    value={poForm.invoiceNumber}
                    onChange={(e) => setPoForm({ ...poForm, invoiceNumber: e.target.value })}
                    placeholder="Supplier Invoice No."
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <input
                    required
                    type="number"
                    min="1"
                    value={poForm.qty}
                    onChange={(e) => setPoForm({ ...poForm, qty: e.target.value })}
                    placeholder="Qty"
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                  />
                  <input
                    required
                    type="number"
                    step="0.01"
                    value={poForm.unitCostRupees}
                    onChange={(e) => setPoForm({ ...poForm, unitCostRupees: e.target.value })}
                    placeholder="Unit Cost ₹"
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                  />
                  <input
                    type="number"
                    step="0.01"
                    value={poForm.paidRupees}
                    onChange={(e) => setPoForm({ ...poForm, paidRupees: e.target.value })}
                    placeholder="Paid ₹"
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                  />
                  <input
                    value={poForm.batchCode}
                    onChange={(e) => setPoForm({ ...poForm, batchCode: e.target.value })}
                    placeholder="Batch Code"
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                  />
                  <input
                    type="date"
                    value={poForm.expiryDate}
                    onChange={(e) => setPoForm({ ...poForm, expiryDate: e.target.value })}
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={poForm.receiveImmediately}
                      onChange={(e) =>
                        setPoForm({ ...poForm, receiveImmediately: e.target.checked })
                      }
                    />
                    Receive into stock immediately
                  </label>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#14532D] text-white font-medium rounded-lg"
                  >
                    Create Purchase Order
                  </button>
                </div>
              </form>

              <div className="bg-white border border-[#E5E2DC] rounded-xl divide-y divide-[#E5E2DC]">
                {purchaseOrders.map((po) => (
                  <div key={po.id} className="p-4 flex items-center justify-between">
                    <div>
                      <div className="font-mono font-semibold text-sm">{po.poNumber}</div>
                      <div className="text-[#57534E]">
                        {supplierMap.get(po.supplierId)?.name} · {po.purchaseDate} · Payment:{' '}
                        {po.paymentStatus}
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="font-mono font-semibold tabular-nums">
                        {formatRupees(po.totalPaise)}
                      </span>
                      {po.status !== 'received' ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await authFetch(`/api/admin/purchase-orders/${po.id}/receive`, {
                              method: 'POST',
                            });
                            notifySuccess(`PO ${po.poNumber} received into stock.`);
                            await loadAdminData();
                          }}
                          className="px-3 py-1.5 bg-[#14532D] text-white rounded-md"
                        >
                          Receive Stock
                        </button>
                      ) : (
                        <span className="text-[#14532D] font-medium">Received</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 11. CUSTOMERS */}
          {section === 'customers' && (
            <div className="p-5 bg-white border border-[#E5E2DC] rounded-xl space-y-4 text-xs">
              <h2 className="font-display text-lg font-semibold">Customers & Loyalty Accounts</h2>
              <table className="w-full text-left">
                <thead className="border-b border-[#E5E2DC] text-[#57534E]">
                  <tr>
                    <th className="py-2">Name</th>
                    <th className="py-2">Email</th>
                    <th className="py-2">Role</th>
                    <th className="py-2 text-right">Loyalty Points</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E2DC]">
                  {usersList.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2.5 font-medium">{u.name || 'Shopper'}</td>
                      <td className="py-2.5">{u.email}</td>
                      <td className="py-2.5 capitalize">{u.role.replace(/_/g, ' ')}</td>
                      <td className="py-2.5 text-right font-mono font-semibold tabular-nums">
                        {u.loyaltyPoints}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 12. COUPONS */}
          {section === 'coupons' && (
            <div className="space-y-6 text-xs">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await authFetch('/api/admin/coupons', {
                    method: 'POST',
                    body: JSON.stringify({
                      code: couponForm.code,
                      description: couponForm.description,
                      discountType: couponForm.discountType,
                      discountValue:
                        couponForm.discountType === 'fixed'
                          ? Math.round(Number(couponForm.discountValue) * 100)
                          : Number(couponForm.discountValue),
                      minOrderPaise: Math.round(Number(couponForm.minOrderRupees) * 100),
                      maxDiscountPaise: Math.round(Number(couponForm.maxDiscountRupees) * 100),
                      usageLimit: Number(couponForm.usageLimit),
                      expiresAt: couponForm.expiresAt,
                    }),
                  });
                  if (res.ok) {
                    setCouponForm({ ...couponForm, code: '', description: '' });
                    notifySuccess('Coupon created.');
                    await loadAdminData();
                  }
                }}
                className="p-5 bg-white border border-[#E5E2DC] rounded-xl space-y-3"
              >
                <h3 className="text-sm font-semibold">Create Coupon</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <input
                    required
                    value={couponForm.code}
                    onChange={(e) =>
                      setCouponForm({ ...couponForm, code: e.target.value.toUpperCase() })
                    }
                    placeholder="CODE (e.g. DIWALI15)"
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono uppercase"
                  />
                  <select
                    value={couponForm.discountType}
                    onChange={(e) =>
                      setCouponForm({ ...couponForm, discountType: e.target.value })
                    }
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2 bg-white"
                  >
                    <option value="percent">Percentage (%)</option>
                    <option value="fixed">Fixed (₹)</option>
                  </select>
                  <input
                    required
                    type="number"
                    value={couponForm.discountValue}
                    onChange={(e) =>
                      setCouponForm({ ...couponForm, discountValue: e.target.value })
                    }
                    placeholder="Discount Value"
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                  />
                  <input
                    type="number"
                    value={couponForm.minOrderRupees}
                    onChange={(e) =>
                      setCouponForm({ ...couponForm, minOrderRupees: e.target.value })
                    }
                    placeholder="Min Order ₹"
                    className="border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    value={couponForm.description}
                    onChange={(e) =>
                      setCouponForm({ ...couponForm, description: e.target.value })
                    }
                    placeholder="Customer-facing offer description"
                    className="flex-1 border border-[#E5E2DC] rounded-lg px-3 py-2"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#14532D] text-white font-medium rounded-lg"
                  >
                    Save Coupon
                  </button>
                </div>
              </form>

              <div className="bg-white border border-[#E5E2DC] rounded-xl divide-y divide-[#E5E2DC]">
                {coupons.map((c) => (
                  <div key={c.id} className="p-4 flex items-center justify-between">
                    <div>
                      <div className="font-mono font-semibold text-sm">{c.code}</div>
                      <div className="text-[#57534E]">
                        {c.description} · Used {c.usedCount}/{c.usageLimit || '∞'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await authFetch(`/api/admin/coupons/${c.id}`, {
                          method: 'PUT',
                          body: JSON.stringify({ isActive: !c.isActive }),
                        });
                        await loadAdminData();
                      }}
                      className="px-3 py-1.5 border border-[#E5E2DC] rounded-lg"
                    >
                      {c.isActive ? 'Active' : 'Inactive'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 13. REVIEWS & 14. RETURNS */}
          {section === 'reviews' && (
            <div className="bg-white border border-[#E5E2DC] rounded-xl divide-y divide-[#E5E2DC] text-xs">
              {reviews.length === 0 ? (
                <div className="p-6 text-[#57534E]">No customer reviews submitted yet.</div>
              ) : (
                reviews.map((r) => (
                  <div key={r.id} className="p-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="font-semibold">
                        {productMap.get(r.productId)?.name} · {r.rating}/5 ★ by {r.authorName}
                      </div>
                      <div className="text-[#57534E] mt-0.5">{r.comment}</div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await authFetch(`/api/admin/reviews/${r.id}`, {
                          method: 'PUT',
                          body: JSON.stringify({ isApproved: !r.isApproved }),
                        });
                        await loadAdminData();
                      }}
                      className="px-3 py-1.5 border border-[#E5E2DC] rounded-lg shrink-0"
                    >
                      {r.isApproved ? 'Published' : 'Hidden'}
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {section === 'returns' && (
            <div className="bg-white border border-[#E5E2DC] rounded-xl divide-y divide-[#E5E2DC] text-xs">
              {returnsList.length === 0 ? (
                <div className="p-6 text-[#57534E]">No return requests yet.</div>
              ) : (
                returnsList.map((ret) => (
                  <div key={ret.id} className="p-4 space-y-2">
                    <div className="flex justify-between font-semibold">
                      <span>
                        Return #{ret.id} · Order #{ret.orderId}
                      </span>
                      <span className="capitalize">{ret.status}</span>
                    </div>
                    <p className="text-[#57534E]">Reason: {ret.reason}</p>
                    {ret.status === 'requested' && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await authFetch(`/api/admin/returns/${ret.id}`, {
                              method: 'PUT',
                              body: JSON.stringify({
                                status: 'refunded',
                                restockSellable: false,
                                inspectionNotes: 'Damaged/opened — excluded from sellable stock',
                              }),
                            });
                            notifySuccess('Return refunded (damaged item NOT restocked).');
                            await loadAdminData();
                          }}
                          className="px-3 py-1.5 bg-[#14532D] text-white rounded-md"
                        >
                          Approve Refund (Damaged / Do Not Restock)
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await authFetch(`/api/admin/returns/${ret.id}`, {
                              method: 'PUT',
                              body: JSON.stringify({
                                status: 'refunded',
                                restockSellable: true,
                                inspectionNotes: 'Sealed & verified sellable',
                              }),
                            });
                            notifySuccess('Return refunded and sealed stock restored.');
                            await loadAdminData();
                          }}
                          className="px-3 py-1.5 border border-[#E5E2DC] rounded-md"
                        >
                          Approve & Restock Sealed
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* 15. EXPENSES */}
          {section === 'expenses' && (
            <div className="space-y-6 text-xs">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await authFetch('/api/admin/expenses', {
                    method: 'POST',
                    body: JSON.stringify({
                      category: expForm.category,
                      description: expForm.description,
                      amountPaise: Math.round(Number(expForm.amountRupees) * 100),
                      expenseDate: expForm.expenseDate,
                      paymentMode: expForm.paymentMode,
                    }),
                  });
                  if (res.ok) {
                    setExpForm({ ...expForm, description: '', amountRupees: '' });
                    notifySuccess('Expense recorded.');
                    await loadAdminData();
                  }
                }}
                className="p-5 bg-white border border-[#E5E2DC] rounded-xl grid grid-cols-1 sm:grid-cols-5 gap-2"
              >
                <select
                  value={expForm.category}
                  onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}
                  className="border border-[#E5E2DC] rounded-lg px-3 py-2 bg-white"
                >
                  <option>Utilities</option>
                  <option>Rent</option>
                  <option>Staff Salaries</option>
                  <option>Delivery Fuel</option>
                  <option>Packaging</option>
                  <option>Maintenance</option>
                </select>
                <input
                  required
                  value={expForm.description}
                  onChange={(e) => setExpForm({ ...expForm, description: e.target.value })}
                  placeholder="Description"
                  className="border border-[#E5E2DC] rounded-lg px-3 py-2"
                />
                <input
                  required
                  type="number"
                  step="0.01"
                  value={expForm.amountRupees}
                  onChange={(e) => setExpForm({ ...expForm, amountRupees: e.target.value })}
                  placeholder="Amount ₹"
                  className="border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                />
                <input
                  type="date"
                  value={expForm.expenseDate}
                  onChange={(e) => setExpForm({ ...expForm, expenseDate: e.target.value })}
                  className="border border-[#E5E2DC] rounded-lg px-3 py-2"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#14532D] text-white font-medium rounded-lg"
                >
                  Record Expense
                </button>
              </form>

              <div className="bg-white border border-[#E5E2DC] rounded-xl divide-y divide-[#E5E2DC]">
                {expenses.map((exp) => (
                  <div key={exp.id} className="p-4 flex items-center justify-between">
                    <div>
                      <div className="font-semibold">
                        {exp.category} · {exp.description}
                      </div>
                      <div className="text-[#57534E]">
                        {exp.expenseDate} · {exp.paymentMode.toUpperCase()}
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="font-mono font-semibold tabular-nums">
                        {formatRupees(exp.amountPaise)}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await authFetch(`/api/admin/expenses/${exp.id}`, { method: 'DELETE' });
                          await loadAdminData();
                        }}
                        className="text-red-700"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 16. SALES & PROFIT REPORTS */}
          {section === 'reports' && (
            <div className="p-6 bg-white border border-[#E5E2DC] rounded-xl space-y-5 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-semibold">
                  Profit & Financial Summary ({reportDays} Days)
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      'saara-financial-summary.csv',
                      ['Metric', 'Amount INR'],
                      [
                        ['Online Sales Revenue', (analytics.onlineRevenue / 100).toFixed(2)],
                        ['POS Store Sales Revenue', (analytics.posRevenue / 100).toFixed(2)],
                        ['Total Revenue', (analytics.totalRevenue / 100).toFixed(2)],
                        ['Cost of Goods Sold (COGS)', (analytics.totalCogs / 100).toFixed(2)],
                        ['Gross Profit', (analytics.grossProfit / 100).toFixed(2)],
                        ['Operating Expenses', (analytics.totalExpenses / 100).toFixed(2)],
                        ['Net Profit', (analytics.netProfit / 100).toFixed(2)],
                      ],
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#E5E2DC] rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" /> Export Report
                </button>
              </div>
              <div className="divide-y divide-[#E5E2DC] max-w-lg">
                <div className="py-2.5 flex justify-between">
                  <span>Online Orders Revenue</span>
                  <span className="font-mono tabular-nums">
                    {formatRupees(analytics.onlineRevenue)}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span>In-Store POS Revenue</span>
                  <span className="font-mono tabular-nums">
                    {formatRupees(analytics.posRevenue)}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between font-semibold">
                  <span>Total Sales Revenue</span>
                  <span className="font-mono tabular-nums">
                    {formatRupees(analytics.totalRevenue)}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between text-[#57534E]">
                  <span>Less: Cost of Goods Sold (COGS)</span>
                  <span className="font-mono tabular-nums">
                    -{formatRupees(analytics.totalCogs)}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between font-semibold">
                  <span>Gross Profit</span>
                  <span className="font-mono tabular-nums">
                    {formatRupees(analytics.grossProfit)}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between text-[#57534E]">
                  <span>Less: Operating Expenses</span>
                  <span className="font-mono tabular-nums">
                    -{formatRupees(analytics.totalExpenses)}
                  </span>
                </div>
                <div className="py-3 flex justify-between text-sm font-semibold text-[#14532D]">
                  <span>Net Profit</span>
                  <span className="font-mono tabular-nums">{formatRupees(analytics.netProfit)}</span>
                </div>
              </div>
            </div>
          )}

          {/* 17. EMPLOYEES */}
          {section === 'employees' && (
            <div className="space-y-6 text-xs">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const res = await authFetch('/api/admin/staff-credentials', {
                      method: 'POST',
                      body: JSON.stringify(staffCredForm),
                    });
                    const data = await res.json();
                    if (!res.ok) {
                      notifyError(data.error || 'Could not save staff login.');
                      return;
                    }
                    setStaffCredForm({ username: '', password: '', name: '', role: 'billing_staff' });
                    notifySuccess('Staff username & password saved.');
                    await loadAdminData();
                  }}
                  className="p-5 bg-white border border-[#E5E2DC] rounded-xl space-y-3"
                >
                  <h3 className="text-sm font-semibold">Create / Reset Staff Password Login</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      required
                      minLength={3}
                      value={staffCredForm.username}
                      onChange={(e) =>
                        setStaffCredForm({ ...staffCredForm, username: e.target.value })
                      }
                      placeholder="Username (e.g. cashier1)"
                      className="border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                    />
                    <input
                      required
                      minLength={8}
                      type="password"
                      value={staffCredForm.password}
                      onChange={(e) =>
                        setStaffCredForm({ ...staffCredForm, password: e.target.value })
                      }
                      placeholder="Password (min. 8 chars)"
                      className="border border-[#E5E2DC] rounded-lg px-3 py-2"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      value={staffCredForm.name}
                      onChange={(e) => setStaffCredForm({ ...staffCredForm, name: e.target.value })}
                      placeholder="Staff Full Name"
                      className="border border-[#E5E2DC] rounded-lg px-3 py-2"
                    />
                    <select
                      value={staffCredForm.role}
                      onChange={(e) => setStaffCredForm({ ...staffCredForm, role: e.target.value })}
                      className="border border-[#E5E2DC] rounded-lg px-3 py-2 bg-white"
                    >
                      <option value="admin">Admin</option>
                      <option value="store_manager">Store Manager</option>
                      <option value="inventory_staff">Inventory Staff</option>
                      <option value="billing_staff">Billing Staff</option>
                      <option value="delivery_staff">Delivery Staff</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#14532D] text-white font-medium rounded-lg"
                  >
                    Save Staff Login
                  </button>
                </form>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const res = await authFetch('/api/admin/staff', {
                      method: 'POST',
                      body: JSON.stringify(staffForm),
                    });
                    const data = await res.json();
                    if (!res.ok) {
                      notifyError(data.error || 'Could not assign role.');
                      return;
                    }
                    setStaffForm({ email: '', name: '', role: 'billing_staff', phone: '' });
                    notifySuccess('Google staff role saved.');
                    await loadAdminData();
                  }}
                  className="p-5 bg-white border border-[#E5E2DC] rounded-xl space-y-3"
                >
                  <h3 className="text-sm font-semibold">Authorize Staff Google Account</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      required
                      type="email"
                      value={staffForm.email}
                      onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                      placeholder="Staff Google Email"
                      className="border border-[#E5E2DC] rounded-lg px-3 py-2"
                    />
                    <input
                      value={staffForm.name}
                      onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
                      placeholder="Full Name"
                      className="border border-[#E5E2DC] rounded-lg px-3 py-2"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={staffForm.role}
                      onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })}
                      className="border border-[#E5E2DC] rounded-lg px-3 py-2 bg-white"
                    >
                      <option value="admin">Admin</option>
                      <option value="store_manager">Store Manager</option>
                      <option value="inventory_staff">Inventory Staff</option>
                      <option value="billing_staff">Billing Staff</option>
                      <option value="delivery_staff">Delivery Staff</option>
                    </select>
                    <input
                      value={staffForm.phone}
                      onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })}
                      placeholder="Phone"
                      className="border border-[#E5E2DC] rounded-lg px-3 py-2"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#14532D] text-white font-medium rounded-lg"
                  >
                    Assign Google Role
                  </button>
                </form>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-[#E5E2DC] rounded-xl divide-y divide-[#E5E2DC]">
                  <div className="p-4 font-semibold text-sm">Username / Password Staff Logins</div>
                  {staffCredentials.length === 0 ? (
                    <div className="p-4 text-[#57534E]">No database password accounts configured yet.</div>
                  ) : (
                    staffCredentials.map((cred) => (
                      <div key={cred.id} className="p-4 flex justify-between items-center">
                        <div>
                          <div className="font-semibold">{cred.name}</div>
                          <div className="text-[#57534E] font-mono">@{cred.username}</div>
                        </div>
                        <span className="capitalize font-medium text-[#14532D]">
                          {cred.role.replace(/_/g, ' ')}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <div className="bg-white border border-[#E5E2DC] rounded-xl divide-y divide-[#E5E2DC]">
                  <div className="p-4 font-semibold text-sm">Authorized Google Staff Accounts</div>
                  {staffInvites.map((inv) => (
                    <div key={inv.id} className="p-4 flex justify-between items-center">
                      <div>
                        <div className="font-semibold">{inv.name || inv.email}</div>
                        <div className="text-[#57534E]">{inv.email}</div>
                      </div>
                      <span className="capitalize font-medium text-[#14532D]">
                        {inv.role.replace(/_/g, ' ')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 18. SETTINGS & BACKUP */}
          {section === 'settings' && (
            <div className="space-y-6 text-xs">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await authFetch('/api/admin/settings', {
                    method: 'PUT',
                    body: JSON.stringify({
                      storeName: settingsForm.storeName,
                      storeTagline: settingsForm.storeTagline,
                      whatsappNumber: settingsForm.whatsappNumber,
                      supportEmail: settingsForm.supportEmail,
                      address: settingsForm.address,
                      gstin: settingsForm.gstin,
                      stateCode: settingsForm.stateCode,
                      freeDeliveryThresholdPaise: Math.round(
                        Number(settingsForm.freeDeliveryThresholdRupees) * 100,
                      ),
                      deliveryFeePaise: Math.round(Number(settingsForm.deliveryFeeRupees) * 100),
                      gstEnabled: settingsForm.gstEnabled,
                      loyaltyEarnRatePercent: Number(settingsForm.loyaltyEarnRatePercent),
                    }),
                  });
                  if (res.ok) {
                    notifySuccess('Store & GST settings updated.');
                    await loadAdminData();
                  }
                }}
                className="p-6 bg-white border border-[#E5E2DC] rounded-xl space-y-4"
              >
                <h2 className="font-display text-lg font-semibold">
                  Store, Delivery & GST Configuration
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[#57534E]">Store Name</label>
                    <input
                      value={settingsForm.storeName}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, storeName: e.target.value })
                      }
                      className="w-full mt-1 border border-[#E5E2DC] rounded-lg px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="text-[#57534E]">WhatsApp Number</label>
                    <input
                      value={settingsForm.whatsappNumber}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, whatsappNumber: e.target.value })
                      }
                      className="w-full mt-1 border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[#57534E]">Store GSTIN (leave blank if unregistered)</label>
                    <input
                      value={settingsForm.gstin}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, gstin: e.target.value.toUpperCase() })
                      }
                      placeholder="33XXXXX0000X1Z5"
                      className="w-full mt-1 border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[#57534E]">Free Delivery Threshold (₹)</label>
                    <input
                      type="number"
                      value={settingsForm.freeDeliveryThresholdRupees}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          freeDeliveryThresholdRupees: e.target.value,
                        })
                      }
                      className="w-full mt-1 border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[#57534E]">Standard Delivery Fee (₹)</label>
                    <input
                      type="number"
                      value={settingsForm.deliveryFeeRupees}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, deliveryFeeRupees: e.target.value })
                      }
                      className="w-full mt-1 border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[#57534E]">Loyalty Earn Rate (%)</label>
                    <input
                      type="number"
                      value={settingsForm.loyaltyEarnRatePercent}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          loyaltyEarnRatePercent: e.target.value,
                        })
                      }
                      className="w-full mt-1 border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[#57534E]">Store Address</label>
                  <input
                    value={settingsForm.address}
                    onChange={(e) => setSettingsForm({ ...settingsForm, address: e.target.value })}
                    className="w-full mt-1 border border-[#E5E2DC] rounded-lg px-3 py-2"
                  />
                </div>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={settingsForm.gstEnabled}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, gstEnabled: e.target.checked })
                    }
                  />
                  Calculate GST breakdown on online orders and POS bills
                </label>
                <div>
                  <button
                    type="submit"
                    className="px-5 py-2.5 bg-[#14532D] text-white font-medium rounded-lg"
                  >
                    Save Settings
                  </button>
                </div>
              </form>

              <div className="p-6 bg-white border border-[#E5E2DC] rounded-xl space-y-3">
                <h3 className="text-sm font-semibold">Database Backup & Export</h3>
                <p className="text-[#57534E]">
                  Download a complete JSON snapshot of products, categories, orders, suppliers, and
                  expenses for offline recovery.
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await authFetch('/api/admin/backup');
                    if (res.ok) {
                      const json = await res.json();
                      const blob = new Blob([JSON.stringify(json, null, 2)], {
                        type: 'application/json',
                      });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `saara-backup-${new Date().toISOString().slice(0, 10)}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 border border-[#E5E2DC] rounded-lg font-medium hover:bg-[#FAF9F6]"
                >
                  <Download className="w-4 h-4" />
                  Download Full JSON Backup
                </button>
              </div>
            </div>
          )}

          {/* 19. ACTIVITY LOGS */}
          {section === 'logs' && (
            <div className="p-5 bg-white border border-[#E5E2DC] rounded-xl space-y-3 text-xs">
              <h2 className="font-display text-lg font-semibold">Admin Activity Audit Logs</h2>
              <div className="divide-y divide-[#E5E2DC]">
                {activityLogs.map((log) => (
                  <div key={log.id} className="py-2.5 flex flex-wrap justify-between gap-2">
                    <div>
                      <span className="font-mono font-semibold">{log.action}</span>{' '}
                      <span className="text-[#57534E]">· {log.details}</span>
                    </div>
                    <div className="text-[#57534E]">
                      {log.actorEmail} · {new Date(log.createdAt).toLocaleString('en-IN')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>

      {(invoiceOrder || invoicePos) && (
        <InvoiceModal
          settings={settings}
          order={invoiceOrder}
          posSale={invoicePos}
          onClose={() => {
            setInvoiceOrder(null);
            setInvoicePos(null);
          }}
        />
      )}
    </div>
  );
}
