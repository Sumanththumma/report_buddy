import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { ModalPortal } from './ModalPortal';
import { CatalogReconciliationModal } from './CatalogReconciliationModal';
import {
  Plus,
  Search,
  Edit3,
  Trash2,
  Package,
  Check,
  X,
  AlertTriangle,
  AlertCircle,
  Sparkles,
  GitMerge,
  ArrowLeftRight,
  Loader2,
  Tag
} from 'lucide-react';
import {
  detectCatalogDuplicates,
  calculateSimilarity,
  findBestCatalogMatch
} from '../utils/productMatcher';

export const ProductsTab = () => {
  const {
    products,
    productAliases,
    zReports,
    addProduct,
    updateProduct,
    deleteProduct,
    deleteProductAlias,
    mergeProducts,
    shopProfile,
    setActiveTab,
    showToast
  } = useApp();

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [productToDelete, setProductToDelete] = useState(null);
  const [isReconcileOpen, setIsReconcileOpen] = useState(false);
  const [mergeState, setMergeState] = useState(null);

  const detectedDuplicates = useMemo(() => detectCatalogDuplicates(products), [products]);
  const currency = shopProfile.currency || '₹';

  const aliasesByProductId = useMemo(() => {
    const map = new Map();
    (productAliases || []).forEach(al => {
      const pid = al.productId || al.product_id;
      if (!pid) return;
      if (!map.has(pid)) map.set(pid, []);
      map.get(pid).push(al);
    });
    return map;
  }, [productAliases]);

  const categoryList = Array.from(new Set(products.map(p => (p.category || 'General').trim()).filter(Boolean)));
  const availableCategories = ['ALL', ...categoryList];

  const [formData, setFormData] = useState({
    name: '',
    hsnCode: '',
    price: '',
    costPrice: '',
    taxRate: 5,
    unit: 'pcs',
    category: 'General',
    stock: 25
  });

  // Live duplicate / word-swap guard when adding or renaming a product
  const duplicateWarning = useMemo(() => {
    const trimmed = (formData.name || '').trim();
    if (!trimmed || trimmed.length < 2) return null;
    const candidates = editingProduct ? products.filter(p => p.id !== editingProduct.id) : products;
    const match = findBestCatalogMatch(trimmed, candidates, productAliases);
    if (match.bestMatch && match.similarity >= 0.72) {
      return {
        product: match.bestMatch,
        similarity: Math.round(match.similarity * 100)
      };
    }
    return null;
  }, [formData.name, editingProduct, products, productAliases]);

  const openAddModal = () => {
    setEditingProduct(null);
    setFormData({
      name: '',
      hsnCode: '',
      price: '',
      costPrice: '',
      taxRate: 5,
      unit: 'pcs',
      category: 'General',
      stock: 20
    });
    setIsModalOpen(true);
  };

  const openEditModal = (prod) => {
    setEditingProduct(prod);
    setFormData({
      name: prod.name,
      hsnCode: prod.hsnCode || '',
      price: prod.price || '',
      costPrice: prod.costPrice || '',
      taxRate: prod.taxRate ?? 5,
      unit: prod.unit || 'pcs',
      category: prod.category || 'General',
      stock: prod.stock ?? 20
    });
    setIsModalOpen(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.price) return;
    if (editingProduct) {
      updateProduct(editingProduct.id, formData);
    } else {
      addProduct(formData);
    }
    setIsModalOpen(false);
  };

  const openMergeModal = (prod, targetProd = null) => {
    const otherProducts = products.filter(p => p.id !== prod.id);
    let defaultTarget = targetProd;
    if (!defaultTarget && otherProducts.length > 0) {
      let highestSim = 0;
      let bestMatch = otherProducts[0];
      otherProducts.forEach(p => {
        const sim = calculateSimilarity(prod.name, p.name);
        if (sim > highestSim) {
          highestSim = sim;
          bestMatch = p;
        }
      });
      defaultTarget = bestMatch;
    }

    setMergeState({
      sourceProduct: prod,
      targetProduct: defaultTarget,
      targetProductId: defaultTarget ? defaultTarget.id : '',
      chosenHsn: 'target',
      chosenPrice: 'target',
      combineStock: true,
      isSubmitting: false
    });
  };

  const handleSwapMergeRoles = () => {
    if (!mergeState || !mergeState.targetProduct) return;
    setMergeState(prev => ({
      ...prev,
      sourceProduct: prev.targetProduct,
      targetProduct: prev.sourceProduct,
      targetProductId: prev.sourceProduct.id,
      chosenHsn: 'target',
      chosenPrice: 'target'
    }));
  };

  const handleConfirmMerge = async () => {
    if (!mergeState || !mergeState.sourceProduct || !mergeState.targetProduct) return;
    setMergeState(prev => ({ ...prev, isSubmitting: true }));
    try {
      const options = {
        combineStock: mergeState.combineStock,
        hsnCode: mergeState.chosenHsn === 'source' ? mergeState.sourceProduct.hsnCode : mergeState.targetProduct.hsnCode,
        price: mergeState.chosenPrice === 'source' ? mergeState.sourceProduct.price : mergeState.targetProduct.price
      };
      await mergeProducts(mergeState.sourceProduct.id, mergeState.targetProduct.id, options);
      setMergeState(null);
    } catch (err) {
      showToast?.('Merge failed: ' + err.message, 'error');
      setMergeState(prev => ({ ...prev, isSubmitting: false }));
    }
  };

  const getMergeImpact = () => {
    if (!mergeState || !mergeState.sourceProduct) return { affectedSalesCount: 0, affectedReportsCount: 0 };
    const sourceNameLower = (mergeState.sourceProduct.name || '').toLowerCase().trim();
    const affectedReports = (zReports || []).filter(r =>
      r.items?.some(it => (it.productName || it.name || '').toLowerCase().trim() === sourceNameLower)
    );
    const affectedSalesCount = affectedReports.reduce((acc, r) =>
      acc + (r.items?.filter(it => (it.productName || it.name || '').toLowerCase().trim() === sourceNameLower).length || 0), 0
    );
    return { affectedSalesCount, affectedReportsCount: affectedReports.length };
  };

  const filteredProducts = products.filter(p => {
    const matchesSearch = p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.hsnCode && p.hsnCode.includes(search));
    const matchesCategory = selectedCategory === 'ALL' || p.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="space-y-5 pb-24">
      {/* Catalog Control Bar */}
      <div className="ledger-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display font-bold text-base text-neutral-900 dark:text-zinc-100">
                Products Catalog ({products.length})
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50">
                Price Source of Truth
              </span>
            </div>
            <p className="text-xs text-neutral-500 dark:text-zinc-400 mt-0.5">
              Authoritative selling rates, HSN codes, GST slabs & saved receipt aliases.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setIsReconcileOpen(true)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-all ${
                detectedDuplicates.length > 0
                  ? 'bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60'
                  : 'bg-neutral-100 hover:bg-neutral-200 dark:bg-zinc-800 text-neutral-800 dark:text-zinc-200 border-neutral-200 dark:border-zinc-700'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-rust-600 dark:text-rust-400" />
              <span>Audit & Reconcile</span>
              {detectedDuplicates.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-white text-[11px] font-bold">
                  {detectedDuplicates.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={openAddModal}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-rust-700 to-copper-600 text-white font-display font-semibold text-xs flex items-center gap-1.5 shadow-spray-rust"
            >
              <Plus className="w-4 h-4" />
              Add Item
            </button>
          </div>
        </div>

        {/* Search & Category Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by product name or HSN code..."
              className="ledger-input pl-9 py-2 text-sm"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {availableCategories.map(cat => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                  selectedCategory === cat
                    ? 'bg-neutral-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                    : 'bg-neutral-100 text-neutral-600 dark:bg-zinc-800 dark:text-zinc-400 hover:text-neutral-900 dark:hover:text-zinc-200'
                }`}
              >
                {cat === 'ALL' ? 'All Items' : cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Empty State */}
      {products.length === 0 ? (
        <div className="ledger-card rounded-2xl p-10 text-center space-y-3">
          <Package className="w-10 h-10 text-rust-600 mx-auto" />
          <p className="font-display font-bold text-base text-neutral-900 dark:text-zinc-100">Catalog is Empty</p>
          <p className="text-sm text-neutral-500 dark:text-zinc-400 max-w-md mx-auto">
            Scan your daily Z-Report to discover items or add products manually to lock in authoritative rates.
          </p>
          <div className="flex items-center justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => setActiveTab('ai_scan')}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-rust-700 to-copper-600 text-white text-xs font-semibold"
            >
              Scan Z-Report
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-zinc-700 text-xs font-semibold"
            >
              + Add Product
            </button>
          </div>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="ledger-card rounded-2xl p-10 text-center text-neutral-500">
          <p className="font-display font-bold text-sm text-neutral-800 dark:text-zinc-200">No matching products found</p>
          <p className="text-xs mt-1">Try a different keyword or clear the category filter.</p>
        </div>
      ) : (
        <>
          {/* Desktop Data Table */}
          <div className="hidden md:block ledger-card rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200/80 dark:border-zinc-800 bg-neutral-50/80 dark:bg-zinc-900/60 text-xs font-semibold text-neutral-500 dark:text-zinc-400">
                    <th className="py-3 px-4">Product Name</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">HSN</th>
                    <th className="py-3 px-3">Unit</th>
                    <th className="py-3 px-3 text-right">Catalog Rate</th>
                    <th className="py-3 px-3 text-right">GST</th>
                    <th className="py-3 px-3 text-right">Stock</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200/70 dark:divide-zinc-800/80 text-sm">
                  {filteredProducts.map(product => {
                    const prodAliases = aliasesByProductId.get(product.id) || [];
                    return (
                      <tr key={product.id} className="hover:bg-neutral-50/70 dark:hover:bg-zinc-900/40 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-neutral-900 dark:text-zinc-100">{product.name}</div>
                          {prodAliases.length > 0 && (
                            <div className="text-xs text-sky-700 dark:text-sky-400 mt-0.5 flex items-center gap-1">
                              <Tag className="w-3 h-3" />
                              {prodAliases.length} alias{prodAliases.length > 1 ? 'es' : ''}: {prodAliases.map(a => a.aliasName).slice(0, 2).join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs text-neutral-600 dark:text-zinc-400">{product.category || 'General'}</td>
                        <td className="py-3 px-3 font-mono text-xs text-neutral-700 dark:text-zinc-300">{product.hsnCode || 'N/A'}</td>
                        <td className="py-3 px-3 text-xs text-neutral-600 dark:text-zinc-400">{product.unit || 'pcs'}</td>
                        <td className="py-3 px-3 text-right font-bold tabular-nums text-neutral-900 dark:text-zinc-100">
                          {currency}{(product.price || 0).toLocaleString()}
                        </td>
                        <td className="py-3 px-3 text-right text-xs tabular-nums text-neutral-600 dark:text-zinc-400">
                          {product.taxRate ?? 5}%
                        </td>
                        <td className="py-3 px-3 text-right">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums ${
                            (product.stock || 0) < 10
                              ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-neutral-100 text-neutral-700 dark:bg-zinc-800 dark:text-zinc-300'
                          }`}>
                            {product.stock ?? 0}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openMergeModal(product)}
                              disabled={products.length <= 1}
                              className="p-1.5 rounded-lg text-neutral-500 hover:text-rust-600 hover:bg-rust-50 dark:hover:bg-rust-950/30 disabled:opacity-30"
                              title="Merge into another product"
                            >
                              <GitMerge className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(product)}
                              className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 dark:hover:text-zinc-100 hover:bg-neutral-100 dark:hover:bg-zinc-800"
                              title="Edit"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setProductToDelete(product)}
                              className="p-1.5 rounded-lg text-neutral-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                              title="Delete"
                            >
                              <Trash2 className="w-4 h-4" />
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

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {filteredProducts.map(product => {
              const prodAliases = aliasesByProductId.get(product.id) || [];
              return (
                <div key={product.id} className="ledger-card rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display font-bold text-sm text-neutral-900 dark:text-zinc-100">{product.name}</h3>
                      <p className="text-xs text-neutral-500 dark:text-zinc-400 mt-0.5">
                        {product.category || 'General'} • HSN <span className="font-mono">{product.hsnCode || 'N/A'}</span> • {product.taxRate ?? 5}% GST
                      </p>
                      {prodAliases.length > 0 && (
                        <p className="text-xs text-sky-600 dark:text-sky-400 mt-0.5">
                          Aliases: {prodAliases.map(a => a.aliasName).join(', ')}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button type="button" onClick={() => openMergeModal(product)} className="p-1.5 rounded-lg text-neutral-500">
                        <GitMerge className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => openEditModal(product)} className="p-1.5 rounded-lg text-neutral-500">
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => setProductToDelete(product)} className="p-1.5 rounded-lg text-neutral-500 hover:text-red-500">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-neutral-100 dark:border-zinc-800 text-sm">
                    <span className="font-bold tabular-nums text-neutral-900 dark:text-zinc-100">
                      {currency}{product.price?.toLocaleString()} / {product.unit || 'pcs'}
                    </span>
                    <span className="text-xs font-semibold text-neutral-500 dark:text-zinc-400">
                      Stock: {product.stock ?? 0}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Add / Edit Product Modal with Live Duplicate Guard & Saved Aliases */}
      <ModalPortal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} closeOnBackdropClick>
        <div className="bg-white dark:bg-zinc-900 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-neutral-200 dark:border-zinc-800 max-h-[90vh] overflow-y-auto">
          <div className="flex items-center justify-between pb-2 border-b border-neutral-100 dark:border-zinc-800">
            <h3 className="font-display font-bold text-base text-neutral-900 dark:text-zinc-100">
              {editingProduct ? 'Edit Catalog Product' : 'Add Catalog Product'}
            </h3>
            <button type="button" onClick={() => setIsModalOpen(false)} className="p-1 text-neutral-400 hover:text-neutral-700">
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
            <div>
              <label className="block text-xs font-semibold text-neutral-500 dark:text-zinc-400 mb-1">Product Name *</label>
              <input
                type="text"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g. 2x2 Cotton Blouse Piece"
                className="ledger-input font-semibold"
              />
              {duplicateWarning && (
                <div className="mt-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
                  <span>
                    Possible duplicate of <strong>{duplicateWarning.product.name}</strong> ({duplicateWarning.similarity}% match).
                  </span>
                  {editingProduct && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsModalOpen(false);
                        openMergeModal(editingProduct, duplicateWarning.product);
                      }}
                      className="px-2 py-1 rounded-lg bg-amber-600 text-white font-semibold shrink-0"
                    >
                      Merge
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-500 dark:text-zinc-400 mb-1">HSN Code *</label>
                <input
                  type="text"
                  required
                  value={formData.hsnCode}
                  onChange={(e) => setFormData({ ...formData, hsnCode: e.target.value })}
                  className="ledger-input font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-500 dark:text-zinc-400 mb-1">Category *</label>
                <input
                  type="text"
                  list="product-category-suggestions"
                  required
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  className="ledger-input font-semibold"
                />
                <datalist id="product-category-suggestions">
                  {categoryList.map(c => <option key={c} value={c} />)}
                  <option value="Matching & Fabric" />
                  <option value="Sarees & Fabrics" />
                  <option value="Blouse Materials" />
                  <option value="Apparel" />
                  <option value="General Retail" />
                </datalist>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-500 dark:text-zinc-400 mb-1">Selling Price ({currency}) *</label>
                <input
                  type="number"
                  required
                  step="0.01"
                  value={formData.price}
                  onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                  className="ledger-input font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-500 dark:text-zinc-400 mb-1">Cost Price ({currency})</label>
                <input
                  type="number"
                  step="0.01"
                  value={formData.costPrice}
                  onChange={(e) => setFormData({ ...formData, costPrice: e.target.value })}
                  className="ledger-input tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-semibold text-neutral-500 dark:text-zinc-400 mb-1">Unit</label>
                <select
                  value={formData.unit}
                  onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                  className="ledger-input py-2"
                >
                  <option value="pcs">pcs</option>
                  <option value="mtr">mtr</option>
                  <option value="kg">kg</option>
                  <option value="gm">gm</option>
                  <option value="roll">roll</option>
                  <option value="pair">pair</option>
                  <option value="box">box</option>
                  <option value="pack">pack</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-500 dark:text-zinc-400 mb-1">GST %</label>
                <select
                  value={formData.taxRate}
                  onChange={(e) => setFormData({ ...formData, taxRate: e.target.value })}
                  className="ledger-input py-2"
                >
                  <option value="0">0%</option>
                  <option value="5">5%</option>
                  <option value="12">12%</option>
                  <option value="18">18%</option>
                  <option value="28">28%</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-500 dark:text-zinc-400 mb-1">Stock</label>
                <input
                  type="number"
                  value={formData.stock}
                  onChange={(e) => setFormData({ ...formData, stock: e.target.value })}
                  className="ledger-input py-2 text-center font-bold tabular-nums"
                />
              </div>
            </div>

            {editingProduct && (aliasesByProductId.get(editingProduct.id) || []).length > 0 && (
              <div className="p-3 rounded-xl bg-neutral-50 dark:bg-zinc-950/50 border border-neutral-200 dark:border-zinc-800 space-y-1.5">
                <span className="text-xs font-semibold text-neutral-600 dark:text-zinc-300 block">
                  Saved Receipt Aliases
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(aliasesByProductId.get(editingProduct.id) || []).map(al => (
                    <span key={al.id} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white dark:bg-zinc-900 border border-neutral-200 dark:border-zinc-700 text-xs font-mono">
                      {al.aliasName}
                      <button
                        type="button"
                        onClick={() => deleteProductAlias(al.id)}
                        className="text-neutral-400 hover:text-red-500"
                        title="Remove alias"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-2 flex gap-2">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-neutral-100 dark:bg-zinc-800 text-neutral-700 dark:text-zinc-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-rust-700 to-copper-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-spray-rust"
              >
                <Check className="w-4 h-4" />
                {editingProduct ? 'Save Changes' : 'Create Product'}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* Delete Confirmation Modal */}
      <ModalPortal isOpen={Boolean(productToDelete)} onClose={() => setProductToDelete(null)} closeOnBackdropClick>
        {productToDelete && (
          <div className="bg-white dark:bg-zinc-900 border border-neutral-200 dark:border-zinc-800 rounded-3xl max-w-sm w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-100 dark:bg-red-950/60 text-red-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display font-bold text-base text-neutral-900 dark:text-zinc-100">Delete Product?</h3>
                <p className="text-xs text-neutral-500 dark:text-zinc-400 mt-1">
                  Remove <strong>{productToDelete.name}</strong> from your catalog. Historical Z-Reports keep their saved records.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setProductToDelete(null)} className="py-2.5 rounded-xl bg-neutral-100 dark:bg-zinc-800 text-xs font-semibold">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteProduct(productToDelete.id);
                  setProductToDelete(null);
                }}
                className="py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
              >
                Delete
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* Merge Products Modal */}
      <ModalPortal isOpen={Boolean(mergeState && mergeState.sourceProduct)} onClose={() => setMergeState(null)} closeOnBackdropClick>
        {mergeState && mergeState.sourceProduct && (
          <div className="bg-white dark:bg-zinc-900 border border-neutral-200 dark:border-zinc-800 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display font-bold text-base text-neutral-900 dark:text-zinc-100">Merge Catalog Products</h3>
                <p className="text-xs text-neutral-500 dark:text-zinc-400">
                  Consolidates past sales and saves the removed name as an automatic receipt alias.
                </p>
              </div>
              <button type="button" onClick={() => setMergeState(null)} className="p-1 text-neutral-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <select
              value={mergeState.targetProductId}
              onChange={(e) => {
                const newTarget = products.find(p => p.id === e.target.value);
                setMergeState(prev => ({ ...prev, targetProductId: e.target.value, targetProduct: newTarget }));
              }}
              className="ledger-input text-sm font-semibold"
            >
              <option value="">-- Choose Master Product --</option>
              {products
                .filter(p => p.id !== mergeState.sourceProduct.id)
                .sort((a, b) => calculateSimilarity(mergeState.sourceProduct.name, b.name) - calculateSimilarity(mergeState.sourceProduct.name, a.name))
                .map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({currency}{p.price}/{p.unit}, HSN {p.hsnCode})
                  </option>
                ))}
            </select>

            {mergeState.targetProduct && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 rounded-2xl bg-red-50/60 dark:bg-red-950/20 border border-red-200 dark:border-red-900/40 text-xs space-y-1">
                    <span className="font-bold text-red-700 dark:text-red-300">REMOVED (BECOMES ALIAS)</span>
                    <div className="font-bold text-sm text-neutral-900 dark:text-zinc-100">{mergeState.sourceProduct.name}</div>
                    <div className="font-mono text-neutral-600 dark:text-zinc-400">
                      {currency}{mergeState.sourceProduct.price} • HSN {mergeState.sourceProduct.hsnCode}
                    </div>
                  </div>
                  <div className="p-3 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/40 text-xs space-y-1">
                    <span className="font-bold text-emerald-700 dark:text-emerald-300">MASTER (SURVIVES)</span>
                    <div className="font-bold text-sm text-neutral-900 dark:text-zinc-100">{mergeState.targetProduct.name}</div>
                    <div className="font-mono text-neutral-600 dark:text-zinc-400">
                      {currency}{mergeState.targetProduct.price} • HSN {mergeState.targetProduct.hsnCode}
                    </div>
                  </div>
                </div>

                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={handleSwapMergeRoles}
                    className="px-3 py-1 rounded-full border border-neutral-200 dark:border-zinc-700 text-xs font-semibold flex items-center gap-1"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5 text-rust-600" />
                    Swap Master & Duplicate
                  </button>
                </div>

                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>
                    Affects {getMergeImpact().affectedSalesCount} line items across {getMergeImpact().affectedReportsCount} reports.
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setMergeState(null)} className="py-2.5 rounded-xl bg-neutral-100 dark:bg-zinc-800 text-xs font-semibold">
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={mergeState.isSubmitting}
                    onClick={handleConfirmMerge}
                    className="py-2.5 rounded-xl bg-gradient-to-r from-rust-700 to-copper-600 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    {mergeState.isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitMerge className="w-4 h-4" />}
                    Confirm & Merge
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </ModalPortal>

      {/* Catalog & Historical Conflict Reconciliation Modal */}
      <CatalogReconciliationModal isOpen={isReconcileOpen} onClose={() => setIsReconcileOpen(false)} />
    </div>
  );
};
