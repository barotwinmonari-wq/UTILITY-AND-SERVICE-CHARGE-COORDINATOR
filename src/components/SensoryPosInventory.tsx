import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  GuideProfile,
  SensoryPosSale,
  SensoryPosSaleItem,
  SensoryProduct,
} from '../types';
import { DEFAULT_SENSORY_PRODUCTS } from '../data/experiencesCatalog';
import { GuideSelector } from './GuideSelector';
import {
  calculatePerGuideShare,
  formatKsh,
  getStockLevelStatus,
} from '../utils/experiencesLogic';
import {
  ShoppingBag,
  Package,
  AlertTriangle,
  Plus,
  Minus,
  Trash2,
  Check,
  Search,
  RefreshCw,
  ChevronDown,
  CheckCircle2,
  X,
} from 'lucide-react';

interface SensoryPosInventoryProps {
  products: SensoryProduct[];
  sales: SensoryPosSale[];
  guides: GuideProfile[];
  onCompleteSale: (
    sale: SensoryPosSale,
    updatedProducts: SensoryProduct[]
  ) => Promise<void>;
  onUpdateProduct: (product: SensoryProduct) => Promise<void>;
  onDeleteProduct: (product: SensoryProduct) => Promise<void>;
  onAddGuide: (name: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const SensoryPosInventory: React.FC<SensoryPosInventoryProps> = ({
  products,
  sales,
  guides,
  onCompleteSale,
  onUpdateProduct,
  onDeleteProduct,
  onAddGuide,
  onNotify,
}) => {
  const [subMode, setSubMode] = useState<'pos' | 'inventory'>('pos');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [selectedVariants, setSelectedVariants] = useState<
    Record<string, string>
  >({});

  // POS Cart state
  const [cart, setCart] = useState<SensoryPosSaleItem[]>([]);
  const [saleDate, setSaleDate] = useState<string>(() =>
    new Date().toISOString().split('T')[0]
  );
  const [customerName, setCustomerName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<
    'M-Pesa' | 'Cash' | 'Card' | 'Bank Transfer'
  >('M-Pesa');
  const [assignedGuides, setAssignedGuides] = useState<string[]>(['Mirundia']);
  const [saleNotes, setSaleNotes] = useState('');
  const [isSubmittingSale, setIsSubmittingSale] = useState(false);

  // Restock & Add Product modal state
  const [restockTarget, setRestockTarget] = useState<SensoryProduct | null>(
    null
  );
  const [restockQty, setRestockQty] = useState<number>(10);
  const [restockVariant, setRestockVariant] = useState<string>('');
  const [isAddProductOpen, setIsAddProductOpen] = useState(false);
  const [newProdName, setNewProdName] = useState('');
  const [newProdCat, setNewProdCat] = useState('Botanical Extracts');
  const [isCatDropdownOpen, setIsCatDropdownOpen] = useState(false);
  const [catQueryActive, setCatQueryActive] = useState(false);
  const catComboboxRef = useRef<HTMLDivElement | null>(null);
  const [newProdUnit, setNewProdUnit] = useState('unit');
  const [newProdPrice, setNewProdPrice] = useState<number>(500);
  const [newProdStock, setNewProdStock] = useState<number>(20);
  const [newProdThreshold, setNewProdThreshold] = useState<number>(5);

  const [deleteTarget, setDeleteTarget] = useState<SensoryProduct | null>(null);
  const [isDeletingProduct, setIsDeletingProduct] = useState(false);
  const [completedSalePopup, setCompletedSalePopup] = useState<{
    sale: SensoryPosSale;
    unitsDeducted: number;
  } | null>(null);

  const activeProducts = useMemo(
    () => products.filter((p) => p.isActive),
    [products]
  );

  const categories = useMemo(() => {
    const cats = new Set<string>();
    activeProducts.forEach((p) => cats.add(p.category));
    return ['All', ...Array.from(cats)];
  }, [activeProducts]);

  const allProductCategories = useMemo(() => {
    const cats = new Set<string>();
    DEFAULT_SENSORY_PRODUCTS.forEach((p) => {
      if (p.category.trim()) cats.add(p.category.trim());
    });
    products.forEach((p) => {
      if (p.category && p.category.trim()) cats.add(p.category.trim());
    });
    return Array.from(cats).sort((a, b) => a.localeCompare(b));
  }, [products]);

  const filteredCategoryOptions = useMemo(() => {
    const q = newProdCat.trim().toLowerCase();
    if (!catQueryActive || !q) return allProductCategories;
    return allProductCategories.filter((c) => c.toLowerCase().includes(q));
  }, [allProductCategories, newProdCat, catQueryActive]);

  const hasExactCategoryMatch = useMemo(() => {
    const q = newProdCat.trim().toLowerCase();
    return allProductCategories.some((c) => c.toLowerCase() === q);
  }, [allProductCategories, newProdCat]);

  useEffect(() => {
    if (!isCatDropdownOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        catComboboxRef.current &&
        !catComboboxRef.current.contains(event.target as Node)
      ) {
        setIsCatDropdownOpen(false);
        setCatQueryActive(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isCatDropdownOpen]);

  const lowStockProducts = useMemo(
    () => activeProducts.filter((p) => getStockLevelStatus(p) !== 'healthy'),
    [activeProducts]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.notes || '').toLowerCase().includes(q)
      );
    });
  }, [activeProducts, searchQuery, categoryFilter]);

  const getAvailableStock = (product: SensoryProduct, variant?: string) => {
    if (variant && product.variantStock && variant in product.variantStock) {
      return product.variantStock[variant] ?? 0;
    }
    return product.stockQty;
  };

  const getCartQtyFor = (productId: string, variant?: string) => {
    return cart
      .filter((c) => c.productId === productId && c.variant === variant)
      .reduce((acc, c) => acc + c.quantity, 0);
  };

  const handleAddToCart = (product: SensoryProduct) => {
    const variant =
      product.variants && product.variants.length > 0
        ? selectedVariants[product.id] || product.variants[0]
        : undefined;

    const available = getAvailableStock(product, variant);
    const alreadyInCart = getCartQtyFor(product.id, variant);
    if (alreadyInCart + 1 > available) {
      onNotify(
        `Insufficient stock for ${product.name}${variant ? ` (${variant})` : ''} (${available} remaining).`
      );
      return;
    }

    setCart((prev) => {
      const idx = prev.findIndex(
        (c) => c.productId === product.id && c.variant === variant
      );
      if (idx >= 0) {
        const next = [...prev];
        const updatedQty = next[idx].quantity + 1;
        next[idx] = {
          ...next[idx],
          quantity: updatedQty,
          subtotalKsh: updatedQty * next[idx].unitPriceKsh,
        };
        return next;
      }
      return [
        ...prev,
        {
          productId: product.id,
          productName: product.name,
          variant,
          quantity: 1,
          unitPriceKsh: product.priceKsh,
          subtotalKsh: product.priceKsh,
        },
      ];
    });
  };

  const handleAdjustCartQty = (index: number, delta: number) => {
    const item = cart[index];
    if (!item) return;
    const product = products.find((p) => p.id === item.productId);
    const nextQty = item.quantity + delta;
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((_, i) => i !== index));
      return;
    }
    if (product) {
      const avail = getAvailableStock(product, item.variant);
      if (nextQty > avail) {
        onNotify(`Only ${avail} available in stock.`);
        return;
      }
    }
    setCart((prev) =>
      prev.map((c, i) =>
        i === index
          ? { ...c, quantity: nextQty, subtotalKsh: nextQty * c.unitPriceKsh }
          : c
      )
    );
  };

  const cartTotalKsh = useMemo(
    () => cart.reduce((acc, item) => acc + item.subtotalKsh, 0),
    [cart]
  );

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) {
      onNotify('Add at least one product to complete a POS sale.');
      return;
    }
    if (assignedGuides.length === 0) {
      onNotify('Select at least one tour guide to attribute this sale.');
      return;
    }

    setIsSubmittingSale(true);
    try {
      const updatedMap = new Map<string, SensoryProduct>();
      for (const item of cart) {
        const current =
          updatedMap.get(item.productId) ||
          products.find((p) => p.id === item.productId);
        if (!current) continue;

        const nextVariantStock = current.variantStock
          ? { ...current.variantStock }
          : undefined;
        if (item.variant && nextVariantStock) {
          const prevVar = nextVariantStock[item.variant] ?? 0;
          nextVariantStock[item.variant] = Math.max(0, prevVar - item.quantity);
        }

        const nextStockQty = nextVariantStock
          ? Object.values(nextVariantStock).reduce((a, b) => a + b, 0)
          : Math.max(0, current.stockQty - item.quantity);

        updatedMap.set(current.id, {
          ...current,
          stockQty: nextStockQty,
          variantStock: nextVariantStock,
        });
      }

      const saleItemsSnapshot = cart.map((item) => ({ ...item }));
      const unitsDeducted = saleItemsSnapshot.reduce(
        (acc, item) => acc + item.quantity,
        0
      );
      const sale: SensoryPosSale = {
        id: `pos_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        saleDate,
        customerName: customerName.trim() || undefined,
        items: saleItemsSnapshot,
        totalAmountKsh: cartTotalKsh,
        assignedGuides: [...assignedGuides],
        perGuideShareKsh: calculatePerGuideShare(cartTotalKsh, assignedGuides),
        paymentMethod,
        notes: saleNotes.trim() || undefined,
        createdAtMs: Date.now(),
      };

      await onCompleteSale(sale, Array.from(updatedMap.values()));

      // Automatically clear POS checkout for a new sale
      setCart([]);
      setCustomerName('');
      setSaleNotes('');
      setPaymentMethod('M-Pesa');
      setSaleDate(new Date().toISOString().split('T')[0]);
      setAssignedGuides([guides[0]?.name || 'Mirundia']);

      // Show confirmation popup notifying that the sale has been recorded
      setCompletedSalePopup({ sale, unitsDeducted });
    } finally {
      setIsSubmittingSale(false);
    }
  };

  const handleConfirmRestock = async () => {
    if (!restockTarget || restockQty <= 0) return;
    const nextVariantStock = restockTarget.variantStock
      ? { ...restockTarget.variantStock }
      : undefined;

    if (restockVariant && nextVariantStock) {
      nextVariantStock[restockVariant] =
        (nextVariantStock[restockVariant] ?? 0) + restockQty;
    }

    const nextStockQty = nextVariantStock
      ? Object.values(nextVariantStock).reduce((a, b) => a + b, 0)
      : restockTarget.stockQty + restockQty;

    await onUpdateProduct({
      ...restockTarget,
      stockQty: nextStockQty,
      variantStock: nextVariantStock,
      lastRestockAt: Date.now(),
    });
    setRestockTarget(null);
    setRestockVariant('');
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newProdName.trim();
    if (!clean) return;
    const id = `prod_${clean.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40)}_${Date.now().toString().slice(-4)}`;
    await onUpdateProduct({
      id,
      name: clean,
      category: newProdCat.trim() || 'Farm Products',
      unitLabel: newProdUnit.trim() || 'unit',
      priceKsh: Math.max(0, Number(newProdPrice || 0)),
      stockQty: Math.max(0, Number(newProdStock || 0)),
      lowStockThreshold: Math.max(0, Number(newProdThreshold || 5)),
      isActive: true,
      lastRestockAt: Date.now(),
    });
    setNewProdName('');
    setIsCatDropdownOpen(false);
    setCatQueryActive(false);
    setIsAddProductOpen(false);
  };

  const handleConfirmDeleteProduct = async () => {
    if (!deleteTarget) return;
    setIsDeletingProduct(true);
    try {
      const target = deleteTarget;
      setCart((prev) => prev.filter((item) => item.productId !== target.id));
      await onDeleteProduct(target);
      setDeleteTarget(null);
    } finally {
      setIsDeletingProduct(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-mode switcher & Low Stock Alert Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 self-start">
          <button
            type="button"
            onClick={() => setSubMode('pos')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              subMode === 'pos'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Point of Sale (POS)</span>
          </button>
          <button
            type="button"
            onClick={() => setSubMode('inventory')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              subMode === 'inventory'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Stock & Restocks ({activeProducts.length})</span>
          </button>
        </div>

        {lowStockProducts.length > 0 && (
          <button
            type="button"
            onClick={() => setSubMode('inventory')}
            className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900 rounded-lg self-start cursor-pointer"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              {lowStockProducts.length} product(s) low or out of stock — review inventory
            </span>
          </button>
        )}
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search teas, mists, hydrosols, spices..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-emerald-600/30"
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap transition-colors cursor-pointer ${
                categoryFilter === cat
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-slate-900 dark:border-white'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {subMode === 'pos' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Catalog Grid (7 cols) */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {filteredProducts.map((product) => {
              const activeVariant =
                product.variants && product.variants.length > 0
                  ? selectedVariants[product.id] || product.variants[0]
                  : undefined;
              const avail = getAvailableStock(product, activeVariant);
              const stockState = getStockLevelStatus(product);

              return (
                <div
                  key={product.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {product.category} · {product.unitLabel}
                        </p>
                        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {product.name}
                        </h4>
                      </div>
                      <span className="text-sm font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        {formatKsh(product.priceKsh)}
                      </span>
                    </div>

                    {product.variants && product.variants.length > 0 && (
                      <select
                        value={activeVariant}
                        onChange={(e) =>
                          setSelectedVariants((prev) => ({
                            ...prev,
                            [product.id]: e.target.value,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
                      >
                        {product.variants.map((v) => (
                          <option key={v} value={v}>
                            {v} ({getAvailableStock(product, v)} left)
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span
                      className={`text-xs font-mono tabular-nums ${
                        avail <= 0
                          ? 'text-red-600 font-semibold'
                          : stockState === 'low'
                            ? 'text-amber-600 font-semibold'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {avail <= 0
                        ? 'Out of stock'
                        : `${avail} ${product.unitLabel} in stock`}
                    </span>

                    <button
                      type="button"
                      disabled={avail <= 0}
                      onClick={() => handleAddToCart(product)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-40 whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* POS Cart & Guide Attribution (5 cols) */}
          <form
            onSubmit={handleCheckout}
            className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 sticky top-24"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  POS Sale Checkout
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Auto-deducts stock & splits commission across guides
                </p>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-xs text-slate-500 hover:text-red-600 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>

            {cart.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                Select products on the left to build a client POS receipt.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto">
                {cart.map((item, idx) => (
                  <div
                    key={`${item.productId}_${item.variant || 'std'}`}
                    className="py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {item.productName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.variant ? `${item.variant} · ` : ''}
                        {formatKsh(item.unitPriceKsh)} each
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-md">
                        <button
                          type="button"
                          onClick={() => handleAdjustCartQty(idx, -1)}
                          className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="px-2 text-xs font-mono tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAdjustCartQty(idx, 1)}
                          className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <span className="text-xs font-semibold font-mono tabular-nums w-20 text-right">
                        {formatKsh(item.subtotalKsh)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCart((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Sale Date
                </label>
                <input
                  type="date"
                  value={saleDate}
                  onChange={(e) => setSaleDate(e.target.value)}
                  required
                  className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Payment Method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as any)}
                  className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="M-Pesa">M-Pesa</option>
                  <option value="Cash">Cash</option>
                  <option value="Card">Card</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Customer Name (Optional)
              </label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Walk-in guest or tour client name"
                className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>

            <GuideSelector
              guides={guides}
              selectedGuides={assignedGuides}
              onChangeSelected={setAssignedGuides}
              totalAmountKsh={cartTotalKsh}
              onAddGuide={onAddGuide}
              label="Credit POS Sale to Guide(s)"
            />

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                Total Sale
              </span>
              <span className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatKsh(cartTotalKsh)}
              </span>
            </div>

            <button
              type="submit"
              disabled={cart.length === 0 || isSubmittingSale}
              className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>
                {isSubmittingSale
                  ? 'Recording POS Sale...'
                  : 'Complete Sale & Deduct Stock'}
              </span>
            </button>
          </form>
        </div>
      ) : (
        /* Inventory & Restock Table */
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Sensory Garden Product Stock Ledger
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Track current stock, Botanical Mist scent variants, low-stock alerts, and restocks
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsAddProductOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Product</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-800/40">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Price (KSH)</th>
                  <th className="py-3 px-4 text-right">On Hand</th>
                  <th className="py-3 px-4 text-right">Alert Min</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filteredProducts.map((p) => {
                  const status = getStockLevelStatus(p);
                  return (
                    <tr
                      key={p.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30"
                    >
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {p.name}
                        </p>
                        {p.variantStock && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {Object.entries(p.variantStock)
                              .map(([v, q]) => `${v}: ${q}`)
                              .join(' · ')}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                        {p.category}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium">
                        {formatKsh(p.priceKsh)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                        {p.stockQty} {p.unitLabel}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                        {p.lowStockThreshold}
                      </td>
                      <td className="py-3 px-4">
                        {status === 'out' ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-red-600 dark:text-red-400">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Out of Stock
                          </span>
                        ) : status === 'low' ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Low Stock
                          </span>
                        ) : (
                          <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                            Healthy
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setRestockTarget(p);
                              setRestockQty(10);
                              setRestockVariant(p.variants?.[0] || '');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Restock</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/70 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap cursor-pointer"
                            title={`Delete ${p.name}`}
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Recent POS Receipts Ledger */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Recent POS Sales Receipts ({sales.length})
          </h3>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            Total POS:{' '}
            {formatKsh(sales.reduce((acc, s) => acc + s.totalAmountKsh, 0))}
          </span>
        </div>

        {sales.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No POS sales recorded yet. Complete a sale above to deduct stock and credit tour guides.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 bg-slate-50/70 dark:bg-slate-800/40">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-4">Items Sold</th>
                  <th className="py-2.5 px-4">Attributed Guide(s)</th>
                  <th className="py-2.5 px-4">Method</th>
                  <th className="py-2.5 px-4 text-right">Total (KSH)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sales.slice(0, 25).map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {s.saleDate}
                    </td>
                    <td className="py-2.5 px-4 font-medium">
                      {s.customerName || 'Walk-in Guest'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">
                      {s.items
                        .map(
                          (i) =>
                            `${i.quantity}× ${i.productName}${i.variant ? ` (${i.variant})` : ''}`
                        )
                        .join(', ')}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">
                      {s.assignedGuides.join(' · ')}
                      {s.assignedGuides.length > 1 && (
                        <span className="text-slate-500 ml-1 font-mono tabular-nums">
                          ({formatKsh(s.perGuideShareKsh)} ea)
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4">{s.paymentMethod}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                      {formatKsh(s.totalAmountKsh)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Restock Modal */}
      {restockTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4">
            <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Restock {restockTarget.name}
            </h4>
            {restockTarget.variants && restockTarget.variants.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Select Scent Variant
                </label>
                <select
                  value={restockVariant}
                  onChange={(e) => setRestockVariant(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  {restockTarget.variants.map((v) => (
                    <option key={v} value={v}>
                      {v} (Currently: {restockTarget.variantStock?.[v] ?? 0})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Units to Add ({restockTarget.unitLabel})
              </label>
              <input
                type="number"
                min={1}
                value={restockQty}
                onChange={(e) => setRestockQty(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRestock}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
              >
                Confirm Restock
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Product Modal */}
      {isAddProductOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleCreateProduct}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Add New Inventory Product
            </h4>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Product Name
                </label>
                <input
                  type="text"
                  required
                  value={newProdName}
                  onChange={(e) => setNewProdName(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div ref={catComboboxRef} className="relative">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Category
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      required
                      role="combobox"
                      aria-expanded={isCatDropdownOpen}
                      aria-autocomplete="list"
                      value={newProdCat}
                      onFocus={() => {
                        setIsCatDropdownOpen(true);
                        setCatQueryActive(false);
                      }}
                      onChange={(e) => {
                        setNewProdCat(e.target.value);
                        setIsCatDropdownOpen(true);
                        setCatQueryActive(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setIsCatDropdownOpen(false);
                          setCatQueryActive(false);
                        }
                      }}
                      placeholder="Select or type category..."
                      className="w-full pl-3 pr-8 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-emerald-600/30"
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label="Toggle category list"
                      onClick={() => {
                        setIsCatDropdownOpen((prev) => {
                          const next = !prev;
                          if (next) setCatQueryActive(false);
                          return next;
                        });
                      }}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${
                          isCatDropdownOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </div>

                  {isCatDropdownOpen && (
                    <div
                      role="listbox"
                      className="absolute left-0 right-0 mt-1 max-h-52 overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg z-30 py-1"
                    >
                      {filteredCategoryOptions.map((cat) => {
                        const isSelected =
                          newProdCat.trim().toLowerCase() === cat.toLowerCase();
                        return (
                          <button
                            key={cat}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              setNewProdCat(cat);
                              setIsCatDropdownOpen(false);
                              setCatQueryActive(false);
                            }}
                            className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-semibold'
                                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span className="truncate">{cat}</span>
                            {isSelected && (
                              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            )}
                          </button>
                        );
                      })}

                      {newProdCat.trim() && !hasExactCategoryMatch && (
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setNewProdCat(newProdCat.trim());
                            setIsCatDropdownOpen(false);
                            setCatQueryActive(false);
                          }}
                          className="w-full px-3 py-2 text-left text-xs border-t border-slate-100 dark:border-slate-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 font-medium flex items-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            Use new category: &ldquo;{newProdCat.trim()}&rdquo;
                          </span>
                        </button>
                      )}

                      {filteredCategoryOptions.length === 0 &&
                        !newProdCat.trim() && (
                          <div className="px-3 py-2 text-xs text-slate-500">
                            No categories available. Type to create one.
                          </div>
                        )}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Unit Label
                  </label>
                  <input
                    type="text"
                    required
                    value={newProdUnit}
                    onChange={(e) => setNewProdUnit(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Price (KSH)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={newProdPrice}
                    onChange={(e) => setNewProdPrice(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Initial Stock
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={newProdStock}
                    onChange={(e) => setNewProdStock(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Low Alert
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={newProdThreshold}
                    onChange={(e) => setNewProdThreshold(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsCatDropdownOpen(false);
                  setCatQueryActive(false);
                  setIsAddProductOpen(false);
                }}
                className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
              >
                Save Product
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Product Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="space-y-1">
              <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Delete Product
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Remove{' '}
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {deleteTarget.name}
                </span>{' '}
                from the POS catalog and active stock list? Past sales receipts
                will remain intact.
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isDeletingProduct}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingProduct}
                onClick={handleConfirmDeleteProduct}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeletingProduct ? 'Deleting...' : 'Delete Product'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sale Recorded Confirmation Pop-up Modal */}
      {completedSalePopup && (() => {
        const s = completedSalePopup.sale;
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pos-sale-recorded-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
            onClick={() => setCompletedSalePopup(null)}
          >
            <div
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bg-emerald-700 text-white px-6 py-5 flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-6 h-6 text-white" />
                  </div>
                  <div>
                    <h3
                      id="pos-sale-recorded-title"
                      className="text-lg font-bold leading-tight"
                    >
                      Sale Recorded
                    </h3>
                    <p className="text-xs text-emerald-100 mt-0.5">
                      Stock deducted ({completedSalePopup.unitsDeducted} unit
                      {completedSalePopup.unitsDeducted === 1 ? '' : 's'}) and POS checkout cleared for the next sale.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCompletedSalePopup(null)}
                  className="p-1 text-emerald-100 hover:text-white rounded-lg cursor-pointer"
                  aria-label="Close sale confirmation popup"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">
                      Customer
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">
                      {s.customerName || 'Walk-in Guest'}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">
                      Items Sold
                    </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200 text-right">
                      {s.items
                        .map(
                          (item) =>
                            `${item.quantity}× ${item.productName}${item.variant ? ` (${item.variant})` : ''}`
                        )
                        .join(', ')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">
                      Payment & Date
                    </span>
                    <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {s.paymentMethod} · {s.saleDate}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">
                      Attributed Guide(s)
                    </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200 text-right">
                      {s.assignedGuides.join(' & ')}
                      {s.assignedGuides.length > 1 && (
                        <span className="text-slate-500 ml-1 font-mono tabular-nums">
                          ({formatKsh(s.perGuideShareKsh)} ea)
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                      Total Sale
                    </span>
                    <span className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatKsh(s.totalAmountKsh)}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setCompletedSalePopup(null)}
                  className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer"
                >
                  Record New Sale
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
