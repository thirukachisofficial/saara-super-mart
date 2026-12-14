import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Heart,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Star,
  Trash2,
  Truck,
  User as UserIcon,
  X,
} from 'lucide-react';
import { authFetch, logOut, optionalAuthFetch, signInWithGoogle } from '../lib/firebase.ts';
import {
  buildWhatsAppOrderUrl,
  buildWhatsAppSupportUrl,
  formatRupees,
} from '../lib/format.ts';
import type {
  CartItem,
  Category,
  CouponPublic,
  CustomerAddress,
  LoyaltyTransaction,
  Order,
  Product,
  ProductReview,
  ReturnRequest,
  StoreSettings,
  UserProfile,
} from '../types.ts';
import { ProductImage } from './ProductImage.tsx';
import { InvoiceModal } from './InvoiceModal.tsx';

interface CustomerStorefrontProps {
  firebaseUser: User | null;
  authReady: boolean;
  onNavigateAdmin: () => void;
}

const CART_STORAGE_KEY = 'saara_super_mart_cart_v1';

export function CustomerStorefront({
  firebaseUser,
  authReady,
  onNavigateAdmin,
}: CustomerStorefrontProps) {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [coupons, setCoupons] = useState<CouponPublic[]>([]);

  // Filtering & search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | 'all'>('all');
  const [collectionTab, setCollectionTab] = useState<'all' | 'featured' | 'bestsellers'>('all');

  // Cart state persisted in localStorage
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      if (saved) return JSON.parse(saved) as CartItem[];
    } catch {
      // ignore invalid JSON
    }
    return [];
  });
  const [cartOpen, setCartOpen] = useState(false);

  // Customer account state
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountTab, setAccountTab] = useState<'orders' | 'addresses' | 'wishlist' | 'loyalty'>('orders');
  const [dbProfile, setDbProfile] = useState<UserProfile | null>(null);
  const [isStaff, setIsStaff] = useState(false);
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [wishlistIds, setWishlistIds] = useState<number[]>([]);
  const [myOrders, setMyOrders] = useState<Order[]>([]);
  const [loyaltyTxns, setLoyaltyTxns] = useState<LoyaltyTransaction[]>([]);
  const [myReturns, setMyReturns] = useState<ReturnRequest[]>([]);

  // Product detail modal
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [productReviews, setProductReviews] = useState<ProductReview[]>([]);
  const [relatedProducts, setRelatedProducts] = useState<Product[]>([]);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewStatusMsg, setReviewStatusMsg] = useState('');

  // Checkout state
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [deliveryType, setDeliveryType] = useState<'delivery' | 'pickup'>('delivery');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'upi_on_delivery' | 'store_pickup_pay'>('cod');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountPaise: number;
    description: string;
  } | null>(null);
  const [couponMessage, setCouponMessage] = useState('');
  const [redeemPoints, setRedeemPoints] = useState(0);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);

  // Modals: Track Order, Invoice, Legal, Address Form, Return Form
  const [trackOpen, setTrackOpen] = useState(false);
  const [trackOrderNumber, setTrackOrderNumber] = useState('');
  const [trackPhoneLast4, setTrackPhoneLast4] = useState('');
  const [trackedOrder, setTrackedOrder] = useState<Order | null>(null);
  const [trackError, setTrackError] = useState('');
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | null>(null);

  // Address form inside Account
  const [newAddress, setNewAddress] = useState({
    label: 'Home',
    recipientName: '',
    phone: '',
    line1: '',
    line2: '',
    city: 'Tiruppur',
    state: 'Tamil Nadu',
    pincode: '',
    isDefault: true,
  });
  const [returnTargetOrderId, setReturnTargetOrderId] = useState<number | null>(null);
  const [returnReason, setReturnReason] = useState('');

  async function loadBootstrap() {
    try {
      setLoading(true);
      setErrorMsg('');
      const res = await fetch('/api/store/bootstrap');
      if (!res.ok) throw new Error('Failed to load catalog.');
      const data = await res.json();
      setSettings(data.settings);
      setCategories(data.categories ?? []);
      setProducts(data.products ?? []);
      setCoupons(data.coupons ?? []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load storefront.');
    } finally {
      setLoading(false);
    }
  }

  async function loadAccountData() {
    if (!firebaseUser) {
      setDbProfile(null);
      setIsStaff(false);
      setAddresses([]);
      setWishlistIds([]);
      setMyOrders([]);
      setLoyaltyTxns([]);
      setMyReturns([]);
      return;
    }
    try {
      const res = await authFetch('/api/auth/me');
      if (!res.ok) return;
      const data = await res.json();
      setDbProfile(data.user);
      setIsStaff(Boolean(data.isStaff));
      setAddresses(data.addresses ?? []);
      setWishlistIds(data.wishlistProductIds ?? []);
      setMyOrders(data.orders ?? []);
      setLoyaltyTxns(data.loyaltyTransactions ?? []);
      setMyReturns(data.returns ?? []);

      if (data.user) {
        setCustomerName((prev) => prev || data.user.name || '');
        setCustomerPhone((prev) => prev || data.user.phone || '');
        setCustomerEmail((prev) => prev || data.user.email || '');
      }
      const defAddr = (data.addresses as CustomerAddress[])?.find((a) => a.isDefault);
      if (defAddr) {
        setDeliveryAddress(
          (prev) =>
            prev ||
            `${defAddr.line1}${defAddr.line2 ? ', ' + defAddr.line2 : ''}, ${defAddr.city}, ${defAddr.state} - ${defAddr.pincode}`,
        );
      }
    } catch {
      // Ignore silent profile refresh error
    }
  }

  useEffect(() => {
    loadBootstrap();
  }, []);

  useEffect(() => {
    if (authReady) {
      loadAccountData();
    }
  }, [authReady, firebaseUser?.uid]);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  // Keep cart products synced with latest stock/price from bootstrap
  useEffect(() => {
    if (products.length === 0) return;
    const map = new Map(products.map((p) => [p.id, p]));
    setCart((prev) =>
      prev
        .map((item) => {
          const fresh = map.get(item.product.id);
          if (!fresh || !fresh.isActive || fresh.stockQty <= 0) return null;
          return { product: fresh, qty: Math.min(item.qty, fresh.stockQty) };
        })
        .filter((x): x is CartItem => x !== null),
    );
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategoryId !== 'all' && p.categoryId !== selectedCategoryId) return false;
      if (collectionTab === 'featured' && !p.isFeatured) return false;
      if (collectionTab === 'bestsellers' && !p.isBestseller) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
      );
    });
  }, [products, selectedCategoryId, collectionTab, searchQuery]);

  const categoryNameMap = useMemo(() => {
    return new Map(categories.map((c) => [c.id, c.name]));
  }, [categories]);

  const cartCount = cart.reduce((sum, item) => sum + item.qty, 0);
  const cartSubtotalPaise = cart.reduce(
    (sum, item) => sum + item.product.pricePaise * item.qty,
    0,
  );
  const couponDiscountPaise = appliedCoupon?.discountPaise ?? 0;
  const maxRedeemablePoints = dbProfile
    ? Math.min(
        dbProfile.loyaltyPoints,
        Math.floor(Math.max(0, cartSubtotalPaise - couponDiscountPaise) / 100),
      )
    : 0;
  const effectiveRedeemPoints = Math.min(redeemPoints, maxRedeemablePoints);
  const loyaltyDiscountPaise = effectiveRedeemPoints * 100;
  const netAfterDiscounts = Math.max(
    0,
    cartSubtotalPaise - couponDiscountPaise - loyaltyDiscountPaise,
  );
  const freeThreshold = settings?.freeDeliveryThresholdPaise ?? 50000;
  const deliveryFee = settings?.deliveryFeePaise ?? 4000;
  const deliveryChargePaise =
    cart.length === 0 || deliveryType === 'pickup' || netAfterDiscounts >= freeThreshold
      ? 0
      : deliveryFee;
  const estimatedTotalPaise = netAfterDiscounts + deliveryChargePaise;

  function addToCart(product: Product) {
    if (product.stockQty <= 0) return;
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        const nextQty = Math.min(existing.qty + 1, product.stockQty);
        return prev.map((i) => (i.product.id === product.id ? { ...i, qty: nextQty } : i));
      }
      return [...prev, { product, qty: 1 }];
    });
  }

  function updateCartQty(productId: number, delta: number) {
    setCart((prev) =>
      prev
        .map((i) => {
          if (i.product.id !== productId) return i;
          const next = Math.min(i.qty + delta, i.product.stockQty);
          return next <= 0 ? null : { ...i, qty: next };
        })
        .filter((x): x is CartItem => x !== null),
    );
    setAppliedCoupon(null);
  }

  function getQtyInCart(productId: number): number {
    return cart.find((i) => i.product.id === productId)?.qty ?? 0;
  }

  async function openProductDetails(product: Product) {
    setActiveProduct(product);
    setProductReviews([]);
    setRelatedProducts([]);
    setReviewStatusMsg('');
    try {
      const res = await fetch(`/api/products/${product.id}/details`);
      if (res.ok) {
        const data = await res.json();
        setProductReviews(data.reviews ?? []);
        setRelatedProducts(data.relatedProducts ?? []);
      }
    } catch {
      // keep modal open with base product
    }
  }

  async function handleToggleWishlist(productId: number) {
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    const res = await authFetch(`/api/customer/wishlist/${productId}`, { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      setWishlistIds((prev) =>
        data.wishlisted ? [...prev, productId] : prev.filter((id) => id !== productId),
      );
    }
  }

  async function handleApplyCoupon() {
    setCouponMessage('');
    if (!couponInput.trim()) return;
    try {
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: couponInput.trim(),
          items: cart.map((c) => ({ productId: c.product.id, qty: c.qty })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAppliedCoupon(null);
        setCouponMessage(data.error || 'Invalid coupon.');
        return;
      }
      setAppliedCoupon({
        code: data.code,
        discountPaise: data.discountPaise,
        description: data.description,
      });
      setCouponMessage(`Applied ${data.code}: saving ${formatRupees(data.discountPaise)}`);
    } catch {
      setCouponMessage('Could not validate coupon.');
    }
  }

  async function handlePlaceOrder(e: React.FormEvent) {
    e.preventDefault();
    setCheckoutError('');
    if (cart.length === 0) {
      setCheckoutError('Add items to your cart first.');
      return;
    }

    setPlacingOrder(true);
    try {
      const res = await optionalAuthFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          customerName,
          customerPhone,
          customerEmail,
          deliveryType,
          deliveryAddress,
          deliveryNotes,
          paymentMethod: deliveryType === 'pickup' ? 'store_pickup_pay' : paymentMethod,
          couponCode: appliedCoupon?.code ?? '',
          redeemPoints: effectiveRedeemPoints,
          items: cart.map((c) => ({ productId: c.product.id, qty: c.qty })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCheckoutError(data.error || 'Unable to place order.');
        return;
      }

      const fullOrder: Order = { ...data.order, items: data.items ?? [] };
      setConfirmedOrder(fullOrder);
      setCart([]);
      setAppliedCoupon(null);
      setCouponInput('');
      setCouponMessage('');
      setRedeemPoints(0);
      await loadBootstrap();
      if (firebaseUser) await loadAccountData();
    } catch {
      setCheckoutError('Network error while placing order.');
    } finally {
      setPlacingOrder(false);
    }
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProduct) return;
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    setReviewStatusMsg('');
    const res = await authFetch('/api/customer/reviews', {
      method: 'POST',
      body: JSON.stringify({
        productId: activeProduct.id,
        rating: reviewRating,
        comment: reviewComment,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setReviewStatusMsg(data.error || 'Could not submit review.');
      return;
    }
    setReviewComment('');
    setReviewStatusMsg('Review published.');
    await openProductDetails(activeProduct);
    await loadBootstrap();
  }

  async function handleTrackOrder(e: React.FormEvent) {
    e.preventDefault();
    setTrackError('');
    setTrackedOrder(null);
    const num = trackOrderNumber.trim().toUpperCase();
    if (!num) {
      setTrackError('Enter an order number.');
      return;
    }
    const res = await fetch(
      `/api/orders/track/${encodeURIComponent(num)}?phone=${encodeURIComponent(trackPhoneLast4)}`,
    );
    const data = await res.json();
    if (!res.ok) {
      setTrackError(data.error || 'Order not found.');
      return;
    }
    setTrackedOrder({ ...data.order, items: data.items ?? [] });
  }

  async function handleAddAddress(e: React.FormEvent) {
    e.preventDefault();
    const res = await authFetch('/api/customer/addresses', {
      method: 'POST',
      body: JSON.stringify(newAddress),
    });
    if (res.ok) {
      setNewAddress({
        label: 'Home',
        recipientName: dbProfile?.name || '',
        phone: dbProfile?.phone || '',
        line1: '',
        line2: '',
        city: 'Tiruppur',
        state: 'Tamil Nadu',
        pincode: '',
        isDefault: false,
      });
      await loadAccountData();
    }
  }

  async function handleCancelOrder(orderId: number) {
    const res = await authFetch(`/api/customer/orders/${orderId}/cancel`, { method: 'POST' });
    if (res.ok) {
      await loadAccountData();
      await loadBootstrap();
    }
  }

  async function handleRequestReturn(e: React.FormEvent) {
    e.preventDefault();
    if (!returnTargetOrderId) return;
    const res = await authFetch('/api/customer/returns', {
      method: 'POST',
      body: JSON.stringify({ orderId: returnTargetOrderId, reason: returnReason }),
    });
    if (res.ok) {
      setReturnTargetOrderId(null);
      setReturnReason('');
      await loadAccountData();
    }
  }

  function handleRepeatOrder(order: Order) {
    const prodMap = new Map(products.map((p) => [p.id, p]));
    const nextCart: CartItem[] = [...cart];
    for (const item of order.items) {
      const prod = prodMap.get(item.productId);
      if (!prod || !prod.isActive || prod.stockQty <= 0) continue;
      const existing = nextCart.find((c) => c.product.id === prod.id);
      if (existing) {
        existing.qty = Math.min(existing.qty + item.qty, prod.stockQty);
      } else {
        nextCart.push({ product: prod, qty: Math.min(item.qty, prod.stockQty) });
      }
    }
    setCart(nextCart);
    setAccountOpen(false);
    setCartOpen(true);
  }

  const whatsappNumber = settings?.whatsappNumber || '+91 9363289822';

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F6] text-[#1A1916]">
      {/* Top Bar Contract: 3 zones only */}
      <header className="sticky top-0 z-30 bg-[#FAF9F6]/95 backdrop-blur-sm border-b border-[#E5E2DC]">
        <div className="max-w-[1280px] mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="/"
            className="font-display text-xl font-bold tracking-tight text-[#1A1916] whitespace-nowrap shrink-0"
          >
            {settings?.storeName || 'Saara Super Mart'}
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#57534E]">
            <a
              href="#catalog"
              className="hover:text-[#1A1916] transition-colors whitespace-nowrap shrink-0"
            >
              Shop
            </a>
            <button
              type="button"
              onClick={() => setTrackOpen(true)}
              className="hover:text-[#1A1916] transition-colors whitespace-nowrap shrink-0"
            >
              Track Order
            </button>
            <button
              type="button"
              onClick={() => setAccountOpen(true)}
              className="hover:text-[#1A1916] transition-colors whitespace-nowrap shrink-0"
            >
              {firebaseUser ? 'Account' : 'Sign In'}
            </button>
            <a
              href="#store-info"
              className="hover:text-[#1A1916] transition-colors whitespace-nowrap shrink-0"
            >
              Delivery & Store
            </a>
            <button
              type="button"
              onClick={onNavigateAdmin}
              className="hover:text-[#1A1916] transition-colors whitespace-nowrap shrink-0"
            >
              Admin
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#14532D] rounded-lg hover:bg-[#166534] transition-colors whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-4 h-4" />
              <span className="tabular-nums">Bag ({cartCount})</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Section 1: Hero Split */}
        <section className="border-b border-[#E5E2DC] bg-[#F3F1EC]">
          <div className="max-w-[1280px] mx-auto px-6 py-10 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <div className="text-xs font-medium text-[#57534E]">
                  Tiruppur Daily Market · Free Delivery Above {formatRupees(freeThreshold)} · WhatsApp {whatsappNumber}
                </div>
                <h1
                  className="font-display font-semibold tracking-tight text-[#1A1916] leading-[1.08]"
                  style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
                >
                  Fresh market produce and everyday pantry staples.
                </h1>
                <p className="text-base text-[#57534E] leading-relaxed max-w-xl">
                  {settings?.storeTagline ||
                    'Farm-harvested fruits, single-origin Indian grains, A2 farm dairy, and household essentials delivered straight from our shelves.'}
                </p>
              </div>

              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-[#57534E] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search rice, ghee, mangoes, tea..."
                      className="w-full pl-10 pr-4 py-3 text-sm bg-white border border-[#E5E2DC] rounded-lg focus:outline-none focus:border-[#14532D]"
                    />
                  </div>
                  <a
                    href="#catalog"
                    className="inline-flex items-center justify-center px-6 py-3 text-sm font-medium text-white bg-[#14532D] rounded-lg hover:bg-[#166534] transition-colors whitespace-nowrap shrink-0"
                  >
                    Browse Catalog
                  </a>
                </div>

                {coupons.length > 0 && (
                  <div className="text-xs text-[#57534E]">
                    Active offers:{' '}
                    {coupons.map((c, idx) => (
                      <span key={c.code}>
                        {idx > 0 ? ' · ' : ''}
                        <span className="font-mono font-medium text-[#14532D]">{c.code}</span> (
                        {c.description})
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[280px] lg:min-h-[380px] rounded-xl overflow-hidden border border-[#E5E2DC] bg-white">
                <ProductImage
                  src="/src/assets/images/hero_supermarket_produce_1797228564305.jpg"
                  alt="Saara Super Mart fresh produce and spice market counters"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: Catalog & Interactive Filters */}
        <section id="catalog" className="max-w-[1280px] mx-auto px-6 py-12 space-y-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#E5E2DC] pb-5">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#1A1916]">
                Market Catalog
              </h2>
              <p className="text-sm text-[#57534E] mt-1 tabular-nums">
                {filteredProducts.length} items available · Live store inventory
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-[#F3F1EC] rounded-lg border border-[#E5E2DC]">
                {(['all', 'featured', 'bestsellers'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setCollectionTab(tab)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      collectionTab === tab
                        ? 'bg-white text-[#1A1916] shadow-sm'
                        : 'text-[#57534E] hover:text-[#1A1916]'
                    }`}
                  >
                    {tab === 'all' ? 'All Items' : tab === 'featured' ? 'Featured' : 'Bestsellers'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Category Filter Strip */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategoryId('all')}
              className={`px-4 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                selectedCategoryId === 'all'
                  ? 'bg-[#14532D] text-white border-[#14532D]'
                  : 'bg-white text-[#57534E] border-[#E5E2DC] hover:text-[#1A1916]'
              }`}
            >
              All Categories
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`px-4 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  selectedCategoryId === cat.id
                    ? 'bg-[#14532D] text-white border-[#14532D]'
                    : 'bg-white text-[#57534E] border-[#E5E2DC] hover:text-[#1A1916]'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>

          {errorMsg && (
            <div className="p-4 rounded-lg border border-red-300 bg-red-50 text-sm text-red-800 flex items-center justify-between">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={loadBootstrap}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-red-200 rounded-md"
              >
                Retry
              </button>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div
                  key={n}
                  className="bg-white border border-[#E5E2DC] rounded-xl h-96 animate-pulse"
                />
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="py-16 text-center bg-white border border-[#E5E2DC] rounded-xl space-y-3">
              <p className="text-base font-medium text-[#1A1916]">No matching items found.</p>
              <p className="text-sm text-[#57534E]">
                Try clearing your search filter or choosing another category.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategoryId('all');
                  setCollectionTab('all');
                }}
                className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] rounded-lg"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredProducts.map((product) => {
                const inCartQty = getQtyInCart(product.id);
                const isWishlisted = wishlistIds.includes(product.id);
                const isOutOfStock = product.stockQty <= 0;
                const isLowStock =
                  product.stockQty > 0 && product.stockQty <= product.lowStockThreshold;
                const catName = categoryNameMap.get(product.categoryId) || 'Grocery';

                return (
                  <article
                    key={product.id}
                    className="group bg-white border border-[#E5E2DC] rounded-xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
                  >
                    <div
                      onClick={() => openProductDetails(product)}
                      className="relative aspect-[4/3] bg-[#F3F1EC] overflow-hidden cursor-pointer"
                    >
                      <ProductImage
                        src={product.imageUrl}
                        alt={product.name}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleWishlist(product.id);
                        }}
                        aria-label={isWishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
                        className="absolute top-3 right-3 p-2 bg-white/90 border border-[#E5E2DC] rounded-lg text-[#57534E] hover:text-[#14532D] transition-colors"
                      >
                        <Heart
                          className={`w-4 h-4 ${
                            isWishlisted ? 'fill-[#14532D] text-[#14532D]' : ''
                          }`}
                        />
                      </button>
                    </div>

                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div>
                        <div className="text-xs text-[#57534E] flex items-center gap-1.5">
                          <span>{catName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{product.unit}</span>
                          {product.reviewCount ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-0.5 tabular-nums">
                                <Star className="w-3 h-3 fill-[#B45309] text-[#B45309]" />
                                {product.avgRating} ({product.reviewCount})
                              </span>
                            </>
                          ) : null}
                        </div>

                        <h3
                          onClick={() => openProductDetails(product)}
                          className="text-base font-semibold text-[#1A1916] mt-1.5 cursor-pointer hover:text-[#14532D] transition-colors"
                        >
                          {product.name}
                        </h3>
                        <p className="text-xs text-[#57534E] mt-1 line-clamp-2">
                          {product.description}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-[#E5E2DC] flex items-center justify-between gap-3">
                        <div>
                          <div className="flex items-baseline gap-2">
                            <span className="font-mono text-base font-semibold text-[#1A1916] tabular-nums">
                              {formatRupees(product.pricePaise)}
                            </span>
                            {product.mrpPaise > product.pricePaise && (
                              <span className="font-mono text-xs text-[#78716C] line-through tabular-nums">
                                {formatRupees(product.mrpPaise)}
                              </span>
                            )}
                          </div>
                          <div
                            className={`text-[11px] font-medium mt-0.5 tabular-nums ${
                              isOutOfStock
                                ? 'text-red-700'
                                : isLowStock
                                  ? 'text-[#B45309]'
                                  : 'text-[#14532D]'
                            }`}
                          >
                            {isOutOfStock
                              ? 'Out of stock'
                              : isLowStock
                                ? `Only ${product.stockQty} left`
                                : 'In stock'}
                          </div>
                        </div>

                        {isOutOfStock ? (
                          <button
                            type="button"
                            disabled
                            className="px-4 py-2 text-xs font-medium text-[#78716C] bg-[#F3F1EC] rounded-lg cursor-not-allowed whitespace-nowrap shrink-0"
                          >
                            Sold Out
                          </button>
                        ) : inCartQty > 0 ? (
                          <div className="inline-flex items-center border border-[#14532D] rounded-lg bg-[#FAF9F6]">
                            <button
                              type="button"
                              onClick={() => updateCartQty(product.id, -1)}
                              className="p-2 text-[#14532D] hover:bg-[#14532D]/10"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="px-2.5 text-xs font-mono font-semibold tabular-nums">
                              {inCartQty}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(product.id, 1)}
                              disabled={inCartQty >= product.stockQty}
                              className="p-2 text-[#14532D] hover:bg-[#14532D]/10 disabled:opacity-40"
                              aria-label="Increase quantity"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => addToCart(product)}
                            className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] rounded-lg hover:bg-[#166534] transition-colors whitespace-nowrap shrink-0"
                          >
                            Add to Bag
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Section 3: Store & Delivery Promise */}
        <section id="store-info" className="border-t border-[#E5E2DC] bg-[#F3F1EC]">
          <div className="max-w-[1280px] mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#1A1916]">
                <Truck className="w-4 h-4 text-[#14532D]" />
                Same-Day Local Delivery
              </div>
              <p className="text-sm text-[#57534E] leading-relaxed">
                Complimentary doorstep delivery on orders above {formatRupees(freeThreshold)}.
                Store pickup ready within 30 minutes.
              </p>
            </div>
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#1A1916]">
                <MapPin className="w-4 h-4 text-[#14532D]" />
                Visit Our Store
              </div>
              <p className="text-sm text-[#57534E] leading-relaxed">
                {settings?.address || '42 Avinashi Road, Tiruppur, Tamil Nadu 641602'}. Open daily
                7:00 AM – 10:00 PM.
              </p>
            </div>
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#1A1916]">
                <MessageCircle className="w-4 h-4 text-[#14532D]" />
                Direct WhatsApp Support
              </div>
              <p className="text-sm text-[#57534E] leading-relaxed">
                Need bulk pantry orders or quick assistance? Message us at {whatsappNumber}.
              </p>
              <a
                href={buildWhatsAppSupportUrl(
                  whatsappNumber,
                  'Hello Saara Super Mart, I have a question about an order.',
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#14532D] hover:underline"
              >
                Chat on WhatsApp →
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#E5E2DC] bg-white">
        <div className="max-w-[1280px] mx-auto px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#57534E]">
          <div>
            © {new Date().getFullYear()} {settings?.storeName || 'Saara Super Mart'}. All rights
            reserved.
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => setLegalModal('privacy')}
              className="hover:text-[#1A1916]"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => setLegalModal('terms')}
              className="hover:text-[#1A1916]"
            >
              Terms & Conditions
            </button>
            <button
              type="button"
              onClick={() => setTrackOpen(true)}
              className="hover:text-[#1A1916]"
            >
              Track Order
            </button>
            <button
              type="button"
              onClick={onNavigateAdmin}
              className="hover:text-[#1A1916] font-medium"
            >
              Admin Portal
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile bottom bar if needed (kept compact < 15% height) */}
      {cartCount > 0 && !cartOpen && (
        <div className="md:hidden fixed bottom-4 inset-x-4 z-30">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="w-full py-3 px-4 bg-[#14532D] text-white rounded-xl shadow-lg flex items-center justify-between text-sm font-medium"
          >
            <span className="tabular-nums">{cartCount} items in bag</span>
            <span className="font-mono tabular-nums">
              {formatRupees(estimatedTotalPaise)} · Checkout
            </span>
          </button>
        </div>
      )}

      {/* Product Detail Modal */}
      {activeProduct && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E5E2DC] rounded-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-[#E5E2DC] px-6 py-4 flex items-center justify-between">
              <div className="text-xs text-[#57534E]">
                {categoryNameMap.get(activeProduct.categoryId)} · SKU {activeProduct.sku}
              </div>
              <button
                type="button"
                onClick={() => setActiveProduct(null)}
                className="p-1.5 text-[#57534E] hover:text-[#1A1916]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-8">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                <div className="aspect-[4/3] rounded-xl overflow-hidden bg-[#F3F1EC] border border-[#E5E2DC]">
                  <ProductImage
                    src={activeProduct.imageUrl}
                    alt={activeProduct.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="space-y-4">
                  <h2 className="font-display text-2xl font-semibold text-[#1A1916]">
                    {activeProduct.name}
                  </h2>
                  <div className="text-xs text-[#57534E]">
                    Pack size: {activeProduct.unit} · GST {activeProduct.gstRatePercent}% included
                    {activeProduct.hsnCode ? ` · HSN ${activeProduct.hsnCode}` : ''}
                  </div>
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono text-2xl font-semibold text-[#1A1916] tabular-nums">
                      {formatRupees(activeProduct.pricePaise)}
                    </span>
                    {activeProduct.mrpPaise > activeProduct.pricePaise && (
                      <span className="font-mono text-sm text-[#78716C] line-through tabular-nums">
                        MRP {formatRupees(activeProduct.mrpPaise)}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-[#57534E] leading-relaxed">
                    {activeProduct.description}
                  </p>
                  <div className="text-xs font-medium text-[#14532D] tabular-nums">
                    {activeProduct.stockQty > 0
                      ? `${activeProduct.stockQty} units currently in stock`
                      : 'Currently out of stock'}
                  </div>
                  <div className="flex items-center gap-3 pt-2">
                    <button
                      type="button"
                      disabled={activeProduct.stockQty <= 0}
                      onClick={() => {
                        addToCart(activeProduct);
                        setActiveProduct(null);
                        setCartOpen(true);
                      }}
                      className="flex-1 py-2.5 px-5 bg-[#14532D] text-white text-sm font-medium rounded-lg hover:bg-[#166534] disabled:bg-[#E5E2DC] disabled:text-[#78716C]"
                    >
                      {activeProduct.stockQty > 0 ? 'Add to Bag & Checkout' : 'Out of Stock'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleWishlist(activeProduct.id)}
                      className="p-2.5 border border-[#E5E2DC] rounded-lg hover:bg-[#FAF9F6]"
                      aria-label="Wishlist"
                    >
                      <Heart
                        className={`w-5 h-5 ${
                          wishlistIds.includes(activeProduct.id)
                            ? 'fill-[#14532D] text-[#14532D]'
                            : 'text-[#57534E]'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>

              {/* Reviews */}
              <div className="border-t border-[#E5E2DC] pt-6 space-y-4">
                <h3 className="text-base font-semibold text-[#1A1916]">Customer Reviews</h3>
                {productReviews.length === 0 ? (
                  <p className="text-xs text-[#57534E]">
                    No reviews yet. Be the first to review this item.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {productReviews.map((rev) => (
                      <div
                        key={rev.id}
                        className="p-3.5 bg-[#FAF9F6] border border-[#E5E2DC] rounded-lg text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#1A1916]">{rev.authorName}</span>
                          <span className="font-mono text-[#B45309] tabular-nums">
                            {rev.rating} / 5 ★
                          </span>
                        </div>
                        <p className="text-[#57534E]">{rev.comment}</p>
                      </div>
                    ))}
                  </div>
                )}

                <form onSubmit={handleSubmitReview} className="space-y-2.5 pt-2">
                  <div className="flex items-center gap-3">
                    <label className="text-xs font-medium text-[#57534E]">Rating:</label>
                    <select
                      value={reviewRating}
                      onChange={(e) => setReviewRating(Number(e.target.value))}
                      className="text-xs border border-[#E5E2DC] rounded-md px-2 py-1 bg-white"
                    >
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>
                          {n} Stars
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Write your honest review..."
                      className="flex-1 text-xs border border-[#E5E2DC] rounded-lg px-3 py-2"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] rounded-lg whitespace-nowrap shrink-0"
                    >
                      {firebaseUser ? 'Post Review' : 'Sign In to Review'}
                    </button>
                  </div>
                  {reviewStatusMsg && (
                    <div className="text-xs text-[#14532D]">{reviewStatusMsg}</div>
                  )}
                </form>
              </div>

              {/* Related Products */}
              {relatedProducts.length > 0 && (
                <div className="border-t border-[#E5E2DC] pt-6 space-y-3">
                  <h3 className="text-base font-semibold text-[#1A1916]">Related Items</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {relatedProducts.map((rel) => (
                      <button
                        key={rel.id}
                        type="button"
                        onClick={() => openProductDetails(rel)}
                        className="text-left p-2.5 border border-[#E5E2DC] rounded-lg hover:bg-[#FAF9F6]"
                      >
                        <div className="text-xs font-medium text-[#1A1916] line-clamp-1">
                          {rel.name}
                        </div>
                        <div className="text-xs font-mono text-[#14532D] mt-1 tabular-nums">
                          {formatRupees(rel.pricePaise)}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Slide-Over Cart & Checkout Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex justify-end">
          <div className="w-full max-w-lg bg-white h-full overflow-y-auto flex flex-col border-l border-[#E5E2DC]">
            <div className="sticky top-0 bg-white border-b border-[#E5E2DC] px-6 py-4 flex items-center justify-between z-10">
              <h2 className="font-display text-xl font-semibold text-[#1A1916]">
                {confirmedOrder ? 'Order Confirmed' : `Shopping Bag (${cartCount})`}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setCartOpen(false);
                  setConfirmedOrder(null);
                }}
                className="p-2 text-[#57534E] hover:text-[#1A1916]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {confirmedOrder ? (
              <div className="p-6 space-y-6">
                <div className="p-5 bg-[#F3F1EC] border border-[#E5E2DC] rounded-xl space-y-2">
                  <div className="inline-flex items-center gap-2 text-[#14532D] font-semibold text-sm">
                    <CheckCircle2 className="w-5 h-5" />
                    Order #{confirmedOrder.orderNumber} Confirmed
                  </div>
                  <p className="text-xs text-[#57534E]">
                    Thank you, {confirmedOrder.customerName}. Your order has been saved and stock
                    has been reserved.
                  </p>
                </div>

                <div className="border border-[#E5E2DC] rounded-xl p-4 space-y-2 text-xs">
                  {confirmedOrder.items.map((item, idx) => (
                    <div key={idx} className="flex justify-between">
                      <span>
                        {item.productName} × {item.qty}
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatRupees(item.lineTotalPaise)}
                      </span>
                    </div>
                  ))}
                  <div className="pt-2 border-t border-[#E5E2DC] flex justify-between font-semibold text-sm">
                    <span>Total Payable</span>
                    <span className="font-mono tabular-nums">
                      {formatRupees(confirmedOrder.totalPaise)}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#57534E]">
                    Includes {formatRupees(confirmedOrder.gstTotalPaise)} GST
                  </div>
                </div>

                <div className="flex flex-col gap-3">
                  <a
                    href={buildWhatsAppOrderUrl(whatsappNumber, confirmedOrder)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-3 px-4 bg-[#14532D] text-white text-sm font-medium rounded-lg text-center hover:bg-[#166534]"
                  >
                    Send Order Summary on WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={() => setInvoiceOrder(confirmedOrder)}
                    className="w-full py-2.5 px-4 border border-[#E5E2DC] text-sm font-medium rounded-lg hover:bg-[#FAF9F6]"
                  >
                    View / Print GST Invoice
                  </button>
                </div>
              </div>
            ) : cart.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
                <ShoppingBag className="w-10 h-10 text-[#78716C]" />
                <p className="text-base font-medium text-[#1A1916]">Your bag is empty</p>
                <p className="text-xs text-[#57534E]">
                  Add fresh produce, rice, dairy, or home essentials to get started.
                </p>
              </div>
            ) : (
              <div className="p-6 space-y-6 flex-1">
                <div className="space-y-3">
                  {cart.map(({ product, qty }) => (
                    <div
                      key={product.id}
                      className="flex items-center justify-between gap-3 pb-3 border-b border-[#E5E2DC]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-[#1A1916] truncate">
                          {product.name}
                        </div>
                        <div className="text-xs text-[#57534E] font-mono tabular-nums">
                          {formatRupees(product.pricePaise)} · {product.unit}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="inline-flex items-center border border-[#E5E2DC] rounded-lg">
                          <button
                            type="button"
                            onClick={() => updateCartQty(product.id, -1)}
                            className="p-1.5 hover:bg-[#FAF9F6]"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-2 text-xs font-mono tabular-nums">{qty}</span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(product.id, 1)}
                            disabled={qty >= product.stockQty}
                            className="p-1.5 hover:bg-[#FAF9F6] disabled:opacity-40"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => updateCartQty(product.id, -qty)}
                          className="p-1.5 text-[#78716C] hover:text-red-700"
                          aria-label="Remove item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Coupon */}
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      placeholder="Promo code (e.g. SAARA10)"
                      className="flex-1 text-xs border border-[#E5E2DC] rounded-lg px-3 py-2 font-mono uppercase"
                    />
                    <button
                      type="button"
                      onClick={handleApplyCoupon}
                      className="px-4 py-2 text-xs font-medium bg-[#F3F1EC] border border-[#E5E2DC] rounded-lg hover:bg-[#E5E2DC]/60 whitespace-nowrap shrink-0"
                    >
                      Apply
                    </button>
                  </div>
                  {couponMessage && (
                    <div className="text-xs text-[#14532D]">{couponMessage}</div>
                  )}
                </div>

                {/* Loyalty Points */}
                {dbProfile && dbProfile.loyaltyPoints > 0 && (
                  <div className="p-3 bg-[#FAF9F6] border border-[#E5E2DC] rounded-lg flex items-center justify-between text-xs">
                    <span>
                      Loyalty Balance:{' '}
                      <strong className="font-mono tabular-nums">
                        {dbProfile.loyaltyPoints} pts
                      </strong>{' '}
                      (₹1/pt)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setRedeemPoints(effectiveRedeemPoints > 0 ? 0 : maxRedeemablePoints)
                      }
                      className="px-2.5 py-1 border border-[#14532D] text-[#14532D] rounded-md font-medium"
                    >
                      {effectiveRedeemPoints > 0
                        ? 'Remove Points'
                        : `Use ${maxRedeemablePoints} pts`}
                    </button>
                  </div>
                )}

                {/* Totals */}
                <div className="p-4 bg-[#FAF9F6] border border-[#E5E2DC] rounded-xl space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#57534E]">Subtotal</span>
                    <span className="font-mono tabular-nums">
                      {formatRupees(cartSubtotalPaise)}
                    </span>
                  </div>
                  {couponDiscountPaise > 0 && (
                    <div className="flex justify-between text-[#14532D]">
                      <span>Coupon ({appliedCoupon?.code})</span>
                      <span className="font-mono tabular-nums">
                        -{formatRupees(couponDiscountPaise)}
                      </span>
                    </div>
                  )}
                  {loyaltyDiscountPaise > 0 && (
                    <div className="flex justify-between text-[#14532D]">
                      <span>Loyalty Points</span>
                      <span className="font-mono tabular-nums">
                        -{formatRupees(loyaltyDiscountPaise)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-[#57534E]">Delivery Charge</span>
                    <span className="font-mono tabular-nums">
                      {deliveryChargePaise === 0 ? 'Free' : formatRupees(deliveryChargePaise)}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-[#E5E2DC] flex justify-between text-sm font-semibold">
                    <span>Estimated Total (incl. GST)</span>
                    <span className="font-mono tabular-nums">
                      {formatRupees(estimatedTotalPaise)}
                    </span>
                  </div>
                </div>

                {/* Checkout Form */}
                <form onSubmit={handlePlaceOrder} className="space-y-3">
                  <h3 className="text-sm font-semibold text-[#1A1916]">Checkout Details</h3>
                  <div className="grid grid-cols-2 gap-2 p-1 bg-[#F3F1EC] rounded-lg border border-[#E5E2DC]">
                    <button
                      type="button"
                      onClick={() => setDeliveryType('delivery')}
                      className={`py-2 text-xs font-medium rounded-md ${
                        deliveryType === 'delivery' ? 'bg-white shadow-sm' : 'text-[#57534E]'
                      }`}
                    >
                      Home Delivery
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeliveryType('pickup')}
                      className={`py-2 text-xs font-medium rounded-md ${
                        deliveryType === 'pickup' ? 'bg-white shadow-sm' : 'text-[#57534E]'
                      }`}
                    >
                      Store Pickup
                    </button>
                  </div>

                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Full Name"
                    className="w-full text-xs border border-[#E5E2DC] rounded-lg px-3 py-2.5"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="Mobile Number (+91...)"
                      className="w-full text-xs border border-[#E5E2DC] rounded-lg px-3 py-2.5"
                    />
                    <input
                      type="email"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="Email (optional)"
                      className="w-full text-xs border border-[#E5E2DC] rounded-lg px-3 py-2.5"
                    />
                  </div>

                  {deliveryType === 'delivery' && (
                    <div className="space-y-2">
                      {addresses.length > 0 && (
                        <select
                          onChange={(e) => {
                            const found = addresses.find((a) => a.id === Number(e.target.value));
                            if (found) {
                              setDeliveryAddress(
                                `${found.line1}${found.line2 ? ', ' + found.line2 : ''}, ${found.city}, ${found.state} - ${found.pincode}`,
                              );
                            }
                          }}
                          className="w-full text-xs border border-[#E5E2DC] rounded-lg px-3 py-2 bg-[#FAF9F6]"
                          defaultValue=""
                        >
                          <option value="" disabled>
                            Choose a saved address...
                          </option>
                          {addresses.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.label}: {a.line1}, {a.city} - {a.pincode}
                            </option>
                          ))}
                        </select>
                      )}
                      <textarea
                        required
                        rows={2}
                        value={deliveryAddress}
                        onChange={(e) => setDeliveryAddress(e.target.value)}
                        placeholder="Full delivery address with landmark & PIN code"
                        className="w-full text-xs border border-[#E5E2DC] rounded-lg px-3 py-2.5"
                      />
                    </div>
                  )}

                  <input
                    type="text"
                    value={deliveryNotes}
                    onChange={(e) => setDeliveryNotes(e.target.value)}
                    placeholder="Delivery instructions (optional)"
                    className="w-full text-xs border border-[#E5E2DC] rounded-lg px-3 py-2.5"
                  />

                  <div className="space-y-1">
                    <label className="text-xs text-[#57534E]">Payment Mode</label>
                    <select
                      value={deliveryType === 'pickup' ? 'store_pickup_pay' : paymentMethod}
                      onChange={(e) =>
                        setPaymentMethod(
                          e.target.value as 'cod' | 'upi_on_delivery' | 'store_pickup_pay',
                        )
                      }
                      className="w-full text-xs border border-[#E5E2DC] rounded-lg px-3 py-2.5 bg-white"
                    >
                      {deliveryType === 'delivery' ? (
                        <>
                          <option value="cod">Cash on Delivery (COD)</option>
                          <option value="upi_on_delivery">UPI on Delivery</option>
                        </>
                      ) : (
                        <option value="store_pickup_pay">Pay at Store Counter</option>
                      )}
                    </select>
                  </div>

                  {checkoutError && (
                    <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                      {checkoutError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={placingOrder}
                    className="w-full py-3 bg-[#14532D] text-white text-sm font-medium rounded-lg hover:bg-[#166534] disabled:opacity-60"
                  >
                    {placingOrder
                      ? 'Confirming Order...'
                      : `Place Order · ${formatRupees(estimatedTotalPaise)}`}
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Customer Account Modal */}
      {accountOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E5E2DC] rounded-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-[#E5E2DC] px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserIcon className="w-4 h-4 text-[#14532D]" />
                <h2 className="font-display text-lg font-semibold">Customer Account</h2>
              </div>
              <button
                type="button"
                onClick={() => setAccountOpen(false)}
                className="p-1.5 text-[#57534E] hover:text-[#1A1916]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!firebaseUser ? (
              <div className="p-10 text-center space-y-4">
                <h3 className="font-display text-2xl font-semibold">
                  Sign in to Saara Super Mart
                </h3>
                <p className="text-sm text-[#57534E] max-w-md mx-auto">
                  Access saved delivery addresses, live order tracking, loyalty rewards, repeat
                  ordering, and product reviews.
                </p>
                <button
                  type="button"
                  onClick={() => signInWithGoogle()}
                  className="px-6 py-3 bg-[#14532D] text-white text-sm font-medium rounded-lg hover:bg-[#166534]"
                >
                  Continue with Google
                </button>
              </div>
            ) : (
              <div className="p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E5E2DC]">
                  <div>
                    <div className="font-semibold text-base">{dbProfile?.name || firebaseUser.displayName}</div>
                    <div className="text-xs text-[#57534E]">
                      {dbProfile?.email || firebaseUser.email} · Loyalty Points:{' '}
                      <strong className="font-mono text-[#14532D] tabular-nums">
                        {dbProfile?.loyaltyPoints ?? 0}
                      </strong>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {isStaff && (
                      <button
                        type="button"
                        onClick={() => {
                          setAccountOpen(false);
                          onNavigateAdmin();
                        }}
                        className="px-3.5 py-2 text-xs font-medium bg-[#14532D] text-white rounded-lg"
                      >
                        Open Admin Console
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => logOut()}
                      className="px-3.5 py-2 text-xs font-medium border border-[#E5E2DC] rounded-lg hover:bg-[#FAF9F6]"
                    >
                      Sign Out
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1 p-1 bg-[#F3F1EC] rounded-lg border border-[#E5E2DC] w-fit">
                  {(['orders', 'addresses', 'wishlist', 'loyalty'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setAccountTab(tab)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize ${
                        accountTab === tab ? 'bg-white shadow-sm' : 'text-[#57534E]'
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>

                {accountTab === 'orders' && (
                  <div className="space-y-4">
                    {myOrders.length === 0 ? (
                      <p className="text-sm text-[#57534E]">You have not placed any orders yet.</p>
                    ) : (
                      myOrders.map((order) => (
                        <div
                          key={order.id}
                          className="p-4 border border-[#E5E2DC] rounded-xl space-y-3 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="font-mono font-semibold text-sm">
                                {order.orderNumber}
                              </span>
                              <span className="text-[#57534E] ml-2">
                                {new Date(order.createdAt).toLocaleDateString('en-IN')}
                              </span>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="font-medium capitalize text-[#14532D]">
                                {order.status.replace(/_/g, ' ')}
                              </span>
                              <span className="font-mono font-semibold text-sm tabular-nums">
                                {formatRupees(order.totalPaise)}
                              </span>
                            </div>
                          </div>

                          <div className="text-[#57534E]">
                            {order.items.map((i) => `${i.productName} ×${i.qty}`).join(', ')}
                          </div>

                          <div className="flex flex-wrap gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleRepeatOrder(order)}
                              className="px-3 py-1.5 bg-[#14532D] text-white rounded-md font-medium"
                            >
                              Repeat Order
                            </button>
                            <button
                              type="button"
                              onClick={() => setInvoiceOrder(order)}
                              className="px-3 py-1.5 border border-[#E5E2DC] rounded-md font-medium"
                            >
                              Invoice
                            </button>
                            {(order.status === 'pending' || order.status === 'confirmed') && (
                              <button
                                type="button"
                                onClick={() => handleCancelOrder(order.id)}
                                className="px-3 py-1.5 border border-red-200 text-red-700 rounded-md font-medium"
                              >
                                Cancel Order
                              </button>
                            )}
                            {order.status === 'delivered' && (
                              <button
                                type="button"
                                onClick={() => setReturnTargetOrderId(order.id)}
                                className="px-3 py-1.5 border border-[#E5E2DC] rounded-md font-medium"
                              >
                                Request Return
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}

                    {returnTargetOrderId && (
                      <form
                        onSubmit={handleRequestReturn}
                        className="p-4 bg-[#FAF9F6] border border-[#E5E2DC] rounded-xl space-y-3"
                      >
                        <div className="text-xs font-semibold">
                          Submit Return Request for Order #{returnTargetOrderId}
                        </div>
                        <textarea
                          required
                          value={returnReason}
                          onChange={(e) => setReturnReason(e.target.value)}
                          placeholder="Describe the issue (e.g. damaged seal, missing item)..."
                          className="w-full text-xs border border-[#E5E2DC] rounded-lg p-2.5 bg-white"
                        />
                        <div className="flex gap-2">
                          <button
                            type="submit"
                            className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] rounded-lg"
                          >
                            Submit Return
                          </button>
                          <button
                            type="button"
                            onClick={() => setReturnTargetOrderId(null)}
                            className="px-4 py-2 text-xs font-medium border border-[#E5E2DC] rounded-lg"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    )}

                    {myReturns.length > 0 && (
                      <div className="pt-2 space-y-2">
                        <div className="text-xs font-semibold">Return Requests</div>
                        {myReturns.map((ret) => (
                          <div
                            key={ret.id}
                            className="p-3 border border-[#E5E2DC] rounded-lg text-xs flex justify-between"
                          >
                            <span>
                              Order #{ret.orderId} · {ret.reason}
                            </span>
                            <span className="font-medium capitalize">{ret.status}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {accountTab === 'addresses' && (
                  <div className="space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {addresses.map((addr) => (
                        <div
                          key={addr.id}
                          className="p-3.5 border border-[#E5E2DC] rounded-xl text-xs space-y-1 flex justify-between items-start"
                        >
                          <div>
                            <div className="font-semibold">
                              {addr.label} {addr.isDefault ? '· Default' : ''}
                            </div>
                            <div className="text-[#57534E]">
                              {addr.recipientName} ({addr.phone})
                            </div>
                            <div className="text-[#57534E]">
                              {addr.line1}, {addr.city} - {addr.pincode}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              await authFetch(`/api/customer/addresses/${addr.id}`, {
                                method: 'DELETE',
                              });
                              await loadAccountData();
                            }}
                            className="p-1 text-[#78716C] hover:text-red-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    <form
                      onSubmit={handleAddAddress}
                      className="p-4 bg-[#FAF9F6] border border-[#E5E2DC] rounded-xl space-y-3 text-xs"
                    >
                      <div className="font-semibold">Add Delivery Address</div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          value={newAddress.label}
                          onChange={(e) => setNewAddress({ ...newAddress, label: e.target.value })}
                          placeholder="Label (Home/Work)"
                          className="border border-[#E5E2DC] rounded-lg px-3 py-2 bg-white"
                        />
                        <input
                          required
                          value={newAddress.recipientName}
                          onChange={(e) =>
                            setNewAddress({ ...newAddress, recipientName: e.target.value })
                          }
                          placeholder="Recipient Name"
                          className="border border-[#E5E2DC] rounded-lg px-3 py-2 bg-white"
                        />
                        <input
                          required
                          value={newAddress.phone}
                          onChange={(e) => setNewAddress({ ...newAddress, phone: e.target.value })}
                          placeholder="Phone"
                          className="border border-[#E5E2DC] rounded-lg px-3 py-2 bg-white"
                        />
                      </div>
                      <input
                        required
                        value={newAddress.line1}
                        onChange={(e) => setNewAddress({ ...newAddress, line1: e.target.value })}
                        placeholder="Street Address / Door No."
                        className="w-full border border-[#E5E2DC] rounded-lg px-3 py-2 bg-white"
                      />
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          required
                          value={newAddress.city}
                          onChange={(e) => setNewAddress({ ...newAddress, city: e.target.value })}
                          placeholder="City"
                          className="border border-[#E5E2DC] rounded-lg px-3 py-2 bg-white"
                        />
                        <input
                          required
                          value={newAddress.state}
                          onChange={(e) => setNewAddress({ ...newAddress, state: e.target.value })}
                          placeholder="State"
                          className="border border-[#E5E2DC] rounded-lg px-3 py-2 bg-white"
                        />
                        <input
                          required
                          value={newAddress.pincode}
                          onChange={(e) =>
                            setNewAddress({ ...newAddress, pincode: e.target.value })
                          }
                          placeholder="6-digit PIN"
                          className="border border-[#E5E2DC] rounded-lg px-3 py-2 bg-white"
                        />
                      </div>
                      <button
                        type="submit"
                        className="px-4 py-2 bg-[#14532D] text-white rounded-lg font-medium"
                      >
                        Save Address
                      </button>
                    </form>
                  </div>
                )}

                {accountTab === 'wishlist' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {wishlistIds.length === 0 ? (
                      <p className="text-sm text-[#57534E]">Your wishlist is empty.</p>
                    ) : (
                      products
                        .filter((p) => wishlistIds.includes(p.id))
                        .map((prod) => (
                          <div
                            key={prod.id}
                            className="p-3.5 border border-[#E5E2DC] rounded-xl flex items-center justify-between gap-3 text-xs"
                          >
                            <div>
                              <div className="font-semibold">{prod.name}</div>
                              <div className="font-mono text-[#14532D] mt-0.5 tabular-nums">
                                {formatRupees(prod.pricePaise)}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                addToCart(prod);
                                setAccountOpen(false);
                                setCartOpen(true);
                              }}
                              className="px-3 py-1.5 bg-[#14532D] text-white rounded-md font-medium"
                            >
                              Add
                            </button>
                          </div>
                        ))
                    )}
                  </div>
                )}

                {accountTab === 'loyalty' && (
                  <div className="space-y-3 text-xs">
                    <div className="p-4 bg-[#FAF9F6] border border-[#E5E2DC] rounded-xl">
                      Earn {settings?.loyaltyEarnRatePercent ?? 2}% back in loyalty points on every
                      online order (1 point = ₹1 discount at checkout).
                    </div>
                    {loyaltyTxns.length === 0 ? (
                      <p className="text-[#57534E]">No loyalty transactions yet.</p>
                    ) : (
                      <div className="border border-[#E5E2DC] rounded-xl divide-y divide-[#E5E2DC]">
                        {loyaltyTxns.map((tx) => (
                          <div key={tx.id} className="p-3 flex justify-between">
                            <span>{tx.reason}</span>
                            <span
                              className={`font-mono font-semibold tabular-nums ${
                                tx.pointsDelta >= 0 ? 'text-[#14532D]' : 'text-[#B45309]'
                              }`}
                            >
                              {tx.pointsDelta >= 0 ? `+${tx.pointsDelta}` : tx.pointsDelta} pts
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Track Order Modal */}
      {trackOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5E2DC] rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold">Track Order</h3>
              <button
                type="button"
                onClick={() => setTrackOpen(false)}
                className="p-1 text-[#57534E]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleTrackOrder} className="space-y-3 text-xs">
              <input
                required
                value={trackOrderNumber}
                onChange={(e) => setTrackOrderNumber(e.target.value)}
                placeholder="Order Number (e.g. SSM-20261213-1042)"
                className="w-full border border-[#E5E2DC] rounded-lg px-3 py-2.5 font-mono uppercase"
              />
              <input
                value={trackPhoneLast4}
                onChange={(e) => setTrackPhoneLast4(e.target.value)}
                placeholder="Last 4 digits of phone number"
                className="w-full border border-[#E5E2DC] rounded-lg px-3 py-2.5 font-mono"
              />
              <button
                type="submit"
                className="w-full py-2.5 bg-[#14532D] text-white rounded-lg font-medium"
              >
                Check Status
              </button>
            </form>
            {trackError && <div className="text-xs text-red-700">{trackError}</div>}
            {trackedOrder && (
              <div className="p-4 bg-[#FAF9F6] border border-[#E5E2DC] rounded-lg text-xs space-y-2">
                <div className="flex justify-between font-semibold">
                  <span className="font-mono">{trackedOrder.orderNumber}</span>
                  <span className="capitalize text-[#14532D]">
                    {trackedOrder.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <div className="text-[#57534E]">
                  Total: <span className="font-mono">{formatRupees(trackedOrder.totalPaise)}</span> ·{' '}
                  {trackedOrder.deliveryType === 'pickup' ? 'Store Pickup' : 'Home Delivery'}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Privacy & Terms Modal */}
      {legalModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5E2DC] rounded-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold">
                {legalModal === 'privacy' ? 'Privacy Policy' : 'Terms & Conditions'}
              </h3>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="p-1 text-[#57534E]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="text-xs text-[#57534E] leading-relaxed space-y-2">
              {legalModal === 'privacy' ? (
                <>
                  <p>
                    Saara Super Mart collects only your contact details, delivery address, and
                    order history needed to fulfill grocery orders, compute GST invoices, and
                    credit loyalty points.
                  </p>
                  <p>
                    Account data is protected by authenticated access controls so customers can
                    access only their own addresses, orders, and wishlist records.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    Prices include applicable Indian GST rates configured per product HSN category.
                    Free delivery applies above {formatRupees(freeThreshold)}.
                  </p>
                  <p>
                    Orders can be cancelled online prior to dispatch. Perishable or opened grocery
                    items require store inspection before return approval.
                  </p>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Invoice Modal */}
      {invoiceOrder && (
        <InvoiceModal
          settings={settings}
          order={invoiceOrder}
          onClose={() => setInvoiceOrder(null)}
        />
      )}
    </div>
  );
}
