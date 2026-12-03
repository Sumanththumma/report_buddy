import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { ModalPortal } from './ModalPortal';
import { 
  Plus, 
  Search, 
  Edit3, 
  Trash2, 
  Package, 
  Check, 
  X, 
  Tag, 
  Boxes, 
  AlertTriangle,
  AlertCircle,
  Sparkles,
  GitMerge,
  ArrowLeftRight,
  Loader2
} from 'lucide-react';
import { detectCatalogDuplicates, calculateSimilarity } from '../utils/productMatcher';

export const ProductsTab = () => {
  const { 
    products, 
    zReports, 
    addProduct, 
    updateProduct, 
    deleteProduct, 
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

  // Duplicates Scanner & Merge State
  const [isScanDuplicatesOpen, setIsScanDuplicatesOpen] = useState(false);
  const detectedDuplicates = detectCatalogDuplicates(products);

  const [mergeState, setMergeState] = useState(null);
  // { sourceProduct, targetProduct, targetProductId, chosenHsn, chosenPrice, combineStock, isSubmitting }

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
      if (showToast) showToast('Merge failed: ' + err.message, 'error');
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
    return {
      affectedSalesCount,
      affectedReportsCount: affectedReports.length
    };
  };

  // Dynamic categories computed from user's authentic products
  const categoryList = Array.from(new Set(products.map(p => (p.category || 'General').trim()).filter(Boolean)));
  const availableCategories = ['ALL', ...categoryList];

  // Form State
  const [formData, setFormData] = useState({
    name: '',
    hsnCode: '',
    price: '',
    costPrice: '',
    taxRate: 18,
    unit: 'pcs',
    category: 'General',
    stock: 25
  });

  const openAddModal = () => {
    setEditingProduct(null);
    setFormData({
      name: '',
      hsnCode: '',
      price: '',
      costPrice: '',
      taxRate: 18,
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
      taxRate: prod.taxRate ?? 18,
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

  const filteredProducts = products.filter(p => {
    const matchesSearch = p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.hsnCode && p.hsnCode.includes(search));
    const matchesCategory = selectedCategory === 'ALL' || p.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="space-y-4 pb-24 animate-fade-in">
      {/* Header and Add Button */}
      <div className="bg-white dark:bg-zinc-900 rounded-3xl p-4 border border-neutral-200/80 dark:border-zinc-800/80 shadow-2xs space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display font-bold text-sm text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
                <Package className="w-4 h-4 text-rust-600 dark:text-rust-400 stroke-[2]" />
                Products Catalog
              </h2>
              <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50">
                Catalog Master
              </span>
            </div>
            <p className="text-[11px] text-neutral-600 dark:text-zinc-400 font-medium mt-0.5">
              {products.length} registered item{products.length === 1 ? '' : 's'} • Authoritative reference for HSN, GST & variety merges
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsScanDuplicatesOpen(!isScanDuplicatesOpen)}
              className={`py-1.5 px-3 rounded-full font-display font-bold text-xs flex items-center gap-1.5 transition-all active:scale-[0.98] border ${
                isScanDuplicatesOpen || detectedDuplicates.length > 0
                  ? 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60'
                  : 'bg-neutral-100 hover:bg-neutral-200 dark:bg-zinc-800 text-neutral-700 dark:text-zinc-300 border-neutral-200 dark:border-zinc-700'
              }`}
              title="Find potential duplicate products in catalog"
            >
              <GitMerge className="w-3.5 h-3.5 text-rust-600 dark:text-rust-400" />
              <span>Find Duplicates</span>
              {detectedDuplicates.length > 0 && (
                <span className="w-4 h-4 rounded-full bg-amber-500 text-white text-[9px] flex items-center justify-center font-bold">
                  {detectedDuplicates.length}
                </span>
              )}
            </button>

            <button
              onClick={openAddModal}
              className="py-1.5 px-3 rounded-full bg-gradient-to-r from-rust-700 to-copper-600 text-white font-display font-bold text-xs flex items-center gap-1 shadow-spray-rust hover:opacity-95 transition-all active:scale-[0.98]"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Item
            </button>
          </div>
        </div>

        {/* Automated Duplicate Detection Drawer */}
        {isScanDuplicatesOpen && (
          <div className="p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 space-y-3 animate-fade-in">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <h4 className="font-display font-bold text-xs text-amber-900 dark:text-amber-200">
                  Potential Duplicates Detected ({detectedDuplicates.length})
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setIsScanDuplicatesOpen(false)}
                className="text-amber-700 hover:text-amber-900 dark:text-amber-400 text-xs font-semibold"
              >
                Close
              </button>
            </div>

            {detectedDuplicates.length === 0 ? (
              <p className="text-[11px] text-neutral-600 dark:text-zinc-400">
                ✨ Your catalog is clean! No duplicate or highly similar product names were detected.
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {detectedDuplicates.map((pair, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-amber-200/80 dark:border-amber-800/50 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-neutral-900 dark:text-neutral-100">{pair.product1.name}</span>
                        <span className="text-[10px] text-amber-700 dark:text-amber-400 font-bold px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950 border border-amber-300 dark:border-amber-800">
                          {pair.similarity}% Match
                        </span>
                        <span className="text-neutral-400">↔</span>
                        <span className="font-bold text-neutral-900 dark:text-neutral-100">{pair.product2.name}</span>
                      </div>
                      <div className="text-[10px] text-neutral-500 dark:text-zinc-400 mt-0.5">
                        HSNs: {pair.product1.hsnCode || 'N/A'} vs {pair.product2.hsnCode || 'N/A'} • Stocks: {pair.product1.stock} vs {pair.product2.stock}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => openMergeModal(pair.product2, pair.product1)}
                      className="py-1 px-3 rounded-lg bg-rust-600 hover:bg-rust-700 text-white font-display font-bold text-[11px] flex items-center gap-1 shrink-0 shadow-2xs transition-transform active:scale-95"
                    >
                      <GitMerge className="w-3 h-3" />
                      Merge
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Search Bar */}
        <div className="relative">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product name or HSN code..."
            className="w-full text-xs bg-neutral-50 dark:bg-zinc-850 border border-neutral-200 dark:border-zinc-800 rounded-xl px-3 py-2 pl-8 outline-none focus:border-neutral-500 text-neutral-900 dark:text-zinc-100 placeholder:text-neutral-500 dark:placeholder:text-zinc-500"
          />
          <Search className="w-3.5 h-3.5 text-neutral-500 dark:text-zinc-400 absolute left-2.5 top-2.5" />
        </div>

        {/* Dynamic Category Pills based on store's actual products */}
        <div className="flex space-x-1.5 overflow-x-auto no-scrollbar pt-0.5">
          {availableCategories.map(cat => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-display font-semibold whitespace-nowrap transition-all ${
                selectedCategory === cat
                  ? 'bg-gradient-to-r from-rust-700 to-copper-600 text-white shadow-spray-rust'
                  : 'bg-neutral-100 text-neutral-600 dark:bg-zinc-800 dark:text-zinc-400 hover:text-neutral-900 dark:hover:text-zinc-200'
              }`}
            >
              {cat === 'ALL' ? 'All Items' : cat}
            </button>
          ))}
        </div>
      </div>

      {/* Product List */}
      <div className="space-y-2.5">
        {products.length === 0 ? (
          <div className="bg-white dark:bg-zinc-900 rounded-3xl p-8 border border-neutral-200/80 dark:border-zinc-800/80 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-rust-50 dark:bg-rust-950/60 border border-rust-200 dark:border-rust-800/60 flex items-center justify-center mx-auto text-rust-600 dark:text-rust-400 shadow-spray-rust">
              <Package className="w-6 h-6 stroke-[1.5]" />
            </div>
            <div>
              <p className="font-display font-bold text-sm text-neutral-800 dark:text-zinc-200">Catalog is Empty</p>
              <p className="text-xs text-neutral-500 dark:text-zinc-400 mt-1 max-w-xs mx-auto">
                Scan your daily Z-Report to discover items and assign their categories, or add products manually.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                onClick={() => setActiveTab('ai_scan')}
                className="px-4 py-2 rounded-full bg-gradient-to-r from-rust-700 to-copper-600 text-white font-display font-bold text-xs shadow-spray-rust flex items-center gap-1.5 transition-all active:scale-95"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Scan Z-Report
              </button>
              <button
                onClick={openAddModal}
                className="px-4 py-2 rounded-full bg-neutral-100 hover:bg-neutral-200 dark:bg-zinc-800 dark:hover:bg-zinc-750 text-neutral-800 dark:text-zinc-200 font-display font-semibold text-xs border border-neutral-200 dark:border-zinc-700 transition-all active:scale-95"
              >
                + Add Product
              </button>
            </div>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="bg-white dark:bg-zinc-900 rounded-3xl p-8 border border-neutral-200/80 dark:border-zinc-800/80 text-center text-neutral-400 dark:text-zinc-500">
            <Package className="w-9 h-9 mx-auto text-neutral-300 dark:text-zinc-700 mb-2 stroke-1" />
            <p className="font-display font-bold text-xs text-neutral-700 dark:text-zinc-300">No matching products found</p>
            <p className="text-[11px] text-neutral-400 dark:text-zinc-500 mt-0.5">Try searching another keyword or clearing category filters.</p>
          </div>
        ) : (
          filteredProducts.map(product => {
            const margin = product.price && product.costPrice 
              ? Math.round(((product.price - product.costPrice) / product.price) * 100) 
              : null;

            return (
              <div 
                key={product.id}
                className="bg-white dark:bg-zinc-900 rounded-2xl p-3.5 border border-neutral-200/80 dark:border-zinc-800/80 shadow-2xs hover:border-neutral-300 dark:hover:border-zinc-700 transition-all space-y-2"
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1 pr-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="font-display font-bold text-xs text-neutral-900 dark:text-neutral-100">
                        {product.name}
                      </h3>
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-neutral-100 dark:bg-zinc-800 text-neutral-700 dark:text-zinc-300 border border-neutral-200 dark:border-zinc-700/60">
                        HSN: {product.hsnCode || 'N/A'}
                      </span>
                    </div>

                    <div className="flex items-center space-x-2 text-[11px] text-neutral-600 dark:text-zinc-400 mt-1 font-medium">
                      <span>{product.category || 'General'}</span>
                      <span>•</span>
                      <span>Unit: {product.unit || 'pcs'}</span>
                      <span>•</span>
                      <span>GST: {product.taxRate ?? 5}% ({(product.taxRate ?? 5)/2}% + {(product.taxRate ?? 5)/2}%)</span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center space-x-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openMergeModal(product)}
                      disabled={products.length <= 1}
                      className="p-1.5 rounded-lg text-neutral-500 hover:text-rust-600 dark:hover:text-rust-400 hover:bg-rust-50 dark:hover:bg-rust-950/30 transition-colors disabled:opacity-30 disabled:pointer-events-none"
                      title="Merge into another product"
                    >
                      <GitMerge className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => openEditModal(product)}
                      className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 dark:hover:text-zinc-100 hover:bg-neutral-100 dark:hover:bg-zinc-800 transition-colors"
                      title="Edit Product"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setProductToDelete(product)}
                      className="p-1.5 rounded-lg text-neutral-500 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                      title="Delete Product"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Price and Stock Row */}
                <div className="flex items-center justify-between pt-2 border-t border-neutral-100 dark:border-zinc-800/80 text-xs">
                  <div className="flex items-baseline space-x-2">
                    <span className="font-display font-extrabold text-sm text-neutral-900 dark:text-neutral-100">
                      {shopProfile.currency}{product.price?.toLocaleString()}
                    </span>
                    {product.costPrice > 0 && (
                      <span className="text-[10px] text-neutral-600 dark:text-zinc-400 font-display">
                        Cost: {shopProfile.currency}{product.costPrice}
                      </span>
                    )}
                    {margin !== null && (
                      <span className="text-[9px] font-display font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.2 rounded border border-emerald-200 dark:border-emerald-800/40">
                        +{margin}%
                      </span>
                    )}
                  </div>

                  <div>
                    <span className={`text-[10px] font-display font-semibold px-2 py-0.5 rounded-full ${
                      (product.stock || 0) < 10
                        ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-300'
                        : 'bg-neutral-100 text-neutral-600 dark:bg-zinc-800 dark:text-zinc-400'
                    }`}>
                      {product.stock ?? 0} {product.unit || 'pcs'}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add / Edit Product Modal */}
      <ModalPortal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        closeOnBackdropClick
      >
        <div className="bg-white dark:bg-zinc-900 rounded-3xl max-w-sm w-full p-5 space-y-4 shadow-2xl border border-neutral-200/80 dark:border-zinc-800/80 animate-scale-up max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-100 dark:border-zinc-800">
              <h3 className="font-display font-bold text-sm text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
                <Package className="w-4 h-4 text-neutral-700 dark:text-zinc-300" />
                {editingProduct ? 'Edit Product' : 'Add New Product'}
              </h3>
              <button 
                onClick={() => setIsModalOpen(false)}
                className="text-neutral-400 hover:text-neutral-600 dark:hover:text-zinc-300 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              {/* Product Name */}
              <div>
                <label className="block text-[10px] font-semibold text-neutral-500 dark:text-zinc-400 uppercase mb-1">
                  Product Name *
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g. Cotton Polo T-Shirt"
                  className="w-full bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-neutral-900 dark:text-zinc-100 outline-none focus:border-neutral-500 font-semibold"
                />
              </div>

              {/* HSN Code & Category */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-semibold text-neutral-500 dark:text-zinc-400 uppercase mb-1">
                    HSN Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.hsnCode}
                    onChange={(e) => setFormData({ ...formData, hsnCode: e.target.value })}
                    placeholder="e.g. 61091000"
                    className="w-full font-mono bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-neutral-900 dark:text-zinc-100 font-bold outline-none focus:border-neutral-500"
                  />
                  <span className="text-[9px] text-neutral-400 dark:text-zinc-500 mt-0.5 block">GST classification</span>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-neutral-500 dark:text-zinc-400 uppercase mb-1">
                    Category *
                  </label>
                  <input
                    type="text"
                    list="product-category-suggestions"
                    required
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    placeholder="e.g. Sarees & Fabrics, Blouse Materials..."
                    className="w-full bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 rounded-xl px-2.5 py-2 text-neutral-900 dark:text-zinc-100 font-semibold text-xs outline-none focus:border-rust-500"
                  />
                  <datalist id="product-category-suggestions">
                    {categoryList.map(c => <option key={c} value={c} />)}
                    <option value="Sarees & Fabrics" />
                    <option value="Blouse Materials" />
                    <option value="Ethnic Wear" />
                    <option value="Apparel" />
                    <option value="Groceries" />
                    <option value="Electronics" />
                    <option value="General Retail" />
                  </datalist>
                  <span className="text-[9px] text-neutral-400 dark:text-zinc-500 mt-0.5 block">Type custom or pick above</span>
                </div>
              </div>

              {/* Selling Price & Cost Price */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-semibold text-neutral-500 dark:text-zinc-400 uppercase mb-1">
                    Selling Price ({shopProfile.currency}) *
                  </label>
                  <input
                    type="number"
                    required
                    step="0.01"
                    value={formData.price}
                    onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                    placeholder="0.00"
                    className="w-full bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-neutral-900 dark:text-zinc-100 font-display font-bold outline-none focus:border-neutral-500"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-neutral-500 dark:text-zinc-400 uppercase mb-1">
                    Cost Price ({shopProfile.currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={formData.costPrice}
                    onChange={(e) => setFormData({ ...formData, costPrice: e.target.value })}
                    placeholder="0.00"
                    className="w-full bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-neutral-900 dark:text-zinc-100 font-display outline-none focus:border-neutral-500"
                  />
                </div>
              </div>

              {/* Unit, Tax Rate & Stock */}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-semibold text-neutral-500 dark:text-zinc-400 uppercase mb-1">
                    Unit
                  </label>
                  <select
                    value={formData.unit}
                    onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                    className="w-full bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 rounded-xl px-2 py-2 text-neutral-900 dark:text-zinc-100 outline-none"
                  >
                    <option value="pcs">pcs</option>
                    <option value="kg">kg</option>
                    <option value="g">gram</option>
                    <option value="box">box</option>
                    <option value="pack">pack</option>
                    <option value="jar">jar</option>
                    <option value="mtr">mtr</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-neutral-500 dark:text-zinc-400 uppercase mb-1">
                    GST Rate %
                  </label>
                  <select
                    value={formData.taxRate}
                    onChange={(e) => setFormData({ ...formData, taxRate: e.target.value })}
                    className="w-full bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 rounded-xl px-2 py-2 text-neutral-900 dark:text-zinc-100 outline-none text-xs"
                  >
                    <option value="0">0% (Nil / Exempt)</option>
                    <option value="5">5% Total (2.5% CGST + 2.5% SGST - Fabrics)</option>
                    <option value="12">12% Total (6% CGST + 6% SGST - Garments &gt; ₹1000)</option>
                    <option value="18">18% Total (9% CGST + 9% SGST - General Retail)</option>
                    <option value="28">28% Total (14% CGST + 14% SGST - Luxury)</option>
                  </select>
                  <p className="text-[10px] text-neutral-500 dark:text-zinc-400 mt-1">
                    Note: 5% GST = 2.5% CGST + 2.5% SGST (Never 5% + 5%).
                  </p>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-neutral-500 dark:text-zinc-400 uppercase mb-1">
                    Stock
                  </label>
                  <input
                    type="number"
                    value={formData.stock}
                    onChange={(e) => setFormData({ ...formData, stock: e.target.value })}
                    className="w-full bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 rounded-xl px-2 py-2 text-center text-neutral-900 dark:text-zinc-100 font-display font-bold outline-none"
                  />
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="pt-2 flex space-x-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-2.5 rounded-full bg-neutral-100 dark:bg-zinc-800 text-neutral-600 dark:text-zinc-400 font-display font-semibold text-xs hover:bg-neutral-200 dark:hover:bg-zinc-700 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-full bg-gradient-to-r from-rust-700 via-rust-600 to-copper-600 hover:from-rust-600 hover:to-copper-500 text-white font-display font-bold text-xs flex items-center justify-center gap-1.5 shadow-spray-rust transition-all active:scale-[0.98]"
                >
                  <Check className="w-4 h-4 stroke-[2]" />
                  {editingProduct ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
      </ModalPortal>

      {/* Custom 2-Step Confirmation Modal for Product Delete */}
      <ModalPortal
        isOpen={Boolean(productToDelete)}
        onClose={() => setProductToDelete(null)}
        backdropClassName="bg-black/60 backdrop-blur-sm"
        closeOnBackdropClick
      >
        {productToDelete && (
          <div className="bg-white dark:bg-zinc-900 border border-neutral-200 dark:border-zinc-800 rounded-3xl max-w-sm w-full p-5 shadow-2xl space-y-4 animate-scale-up">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-red-100 dark:bg-red-950/60 border border-red-200 dark:border-red-800/60 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 stroke-[2]" />
              </div>
              <div className="flex-1">
                <h3 className="font-display font-bold text-sm text-neutral-900 dark:text-neutral-100">
                  Delete Product from Catalog?
                </h3>
                <p className="text-[11px] text-neutral-500 dark:text-zinc-400 mt-0.5">
                  Are you sure you want to permanently delete this product?
                </p>
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-neutral-50 dark:bg-zinc-850/80 border border-neutral-100 dark:border-zinc-800 text-xs space-y-1.5">
              <div className="flex justify-between text-neutral-600 dark:text-zinc-400">
                <span>Product Name:</span>
                <span className="font-bold text-neutral-900 dark:text-neutral-100">{productToDelete.name}</span>
              </div>
              <div className="flex justify-between text-neutral-600 dark:text-zinc-400">
                <span>Category:</span>
                <span className="text-neutral-900 dark:text-neutral-100">{productToDelete.category || 'General'}</span>
              </div>
              <div className="flex justify-between text-neutral-600 dark:text-zinc-400">
                <span>HSN Code:</span>
                <span className="font-mono text-neutral-900 dark:text-neutral-100">{productToDelete.hsnCode || 'N/A'}</span>
              </div>
              <div className="flex justify-between text-neutral-600 dark:text-zinc-400">
                <span>Selling Price:</span>
                <span className="font-display font-bold text-neutral-900 dark:text-neutral-100">
                  {shopProfile.currency}{productToDelete.price?.toLocaleString()}
                </span>
              </div>
            </div>

            <p className="text-[11px] text-neutral-500 dark:text-zinc-400">
              Past Z-Reports and daily journal entries that recorded sales of this product will keep their historical records intact.
            </p>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setProductToDelete(null)}
                className="py-2.5 px-3 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-zinc-800 dark:hover:bg-zinc-750 text-neutral-800 dark:text-zinc-200 font-display font-semibold text-xs transition-colors"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={() => {
                  deleteProduct(productToDelete.id);
                  setProductToDelete(null);
                }}
                className="py-2.5 px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white font-display font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 shadow-sm active:scale-95"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Yes, Delete
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* Dedicated Merge Products & Sales Data Modal */}
      <ModalPortal
        isOpen={Boolean(mergeState && mergeState.sourceProduct)}
        onClose={() => setMergeState(null)}
        backdropClassName="bg-black/60 backdrop-blur-sm"
        closeOnBackdropClick
      >
        {mergeState && mergeState.sourceProduct && (
          <div className="bg-white dark:bg-zinc-900 border border-neutral-200 dark:border-zinc-800 rounded-3xl max-w-lg w-full p-5 shadow-2xl space-y-4 animate-scale-up max-h-[90vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-rust-50 dark:bg-rust-950/60 border border-rust-200 dark:border-rust-800/60 text-rust-600 dark:text-rust-400 flex items-center justify-center shrink-0">
                  <GitMerge className="w-5 h-5 stroke-[2]" />
                </div>
                <div>
                  <h3 className="font-display font-bold text-sm text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
                    Merge Catalog Products
                  </h3>
                  <p className="text-[11px] text-neutral-500 dark:text-zinc-400 mt-0.5">
                    Consolidate duplicates, HSN codes, and past sales into one master item.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMergeState(null)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-zinc-200 hover:bg-neutral-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Target Master Selector */}
            <div className="space-y-1.5">
              <label className="text-xs font-display font-bold text-neutral-800 dark:text-zinc-200 flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5 text-rust-600 dark:text-rust-400" />
                Select Master Target Product (Survives):
              </label>
              <select
                value={mergeState.targetProductId}
                onChange={(e) => {
                  const newTarget = products.find(p => p.id === e.target.value);
                  setMergeState(prev => ({
                    ...prev,
                    targetProductId: e.target.value,
                    targetProduct: newTarget
                  }));
                }}
                className="w-full text-xs font-semibold bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-neutral-900 dark:text-neutral-100 outline-none focus:border-rust-500"
              >
                <option value="">-- Choose Master Product --</option>
                {products
                  .filter(p => p.id !== mergeState.sourceProduct.id)
                  .sort((a, b) => calculateSimilarity(mergeState.sourceProduct.name, b.name) - calculateSimilarity(mergeState.sourceProduct.name, a.name))
                  .map(p => {
                    const sim = Math.round(calculateSimilarity(mergeState.sourceProduct.name, p.name) * 100);
                    return (
                      <option key={p.id} value={p.id}>
                        {p.name} (HSN: {p.hsnCode || 'N/A'}, {shopProfile.currency}{p.price}, {p.stock} in stock){sim >= 50 ? ` • ${sim}% similar` : ''}
                      </option>
                    );
                  })}
              </select>
            </div>

            {mergeState.targetProduct && (
              <>
                {/* Visual Flow / Side-by-Side Comparison */}
                <div className="relative pt-1">
                  <div className="grid grid-cols-2 gap-2">
                    {/* Source (Duplicate to be removed) */}
                    <div className="p-3 rounded-2xl bg-red-50/50 dark:bg-red-950/20 border border-red-200/80 dark:border-red-900/40 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-red-100 text-red-800 dark:bg-red-900/60 dark:text-red-300">
                          DUPLICATE (REMOVED)
                        </span>
                      </div>
                      <div>
                        <span className="font-display font-bold text-xs text-neutral-900 dark:text-neutral-100 block truncate" title={mergeState.sourceProduct.name}>
                          {mergeState.sourceProduct.name}
                        </span>
                        <div className="text-[10px] text-neutral-500 dark:text-zinc-400 space-y-0.5 mt-1 font-mono">
                          <div>HSN: <span className="font-bold">{mergeState.sourceProduct.hsnCode || 'N/A'}</span></div>
                          <div>Price: <span className="font-bold">{shopProfile.currency}{mergeState.sourceProduct.price}</span></div>
                          <div>Stock: <span className="font-bold">{mergeState.sourceProduct.stock || 0} units</span></div>
                        </div>
                      </div>
                    </div>

                    {/* Target (Master to survive) */}
                    <div className="p-3 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-900/40 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300">
                          MASTER (SURVIVES)
                        </span>
                      </div>
                      <div>
                        <span className="font-display font-bold text-xs text-neutral-900 dark:text-neutral-100 block truncate" title={mergeState.targetProduct.name}>
                          {mergeState.targetProduct.name}
                        </span>
                        <div className="text-[10px] text-neutral-500 dark:text-zinc-400 space-y-0.5 mt-1 font-mono">
                          <div>HSN: <span className="font-bold">{mergeState.targetProduct.hsnCode || 'N/A'}</span></div>
                          <div>Price: <span className="font-bold">{shopProfile.currency}{mergeState.targetProduct.price}</span></div>
                          <div>Stock: <span className="font-bold">{mergeState.targetProduct.stock || 0} units</span></div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Swap Direction Button in the Center */}
                  <div className="flex justify-center -my-2.5 relative z-10">
                    <button
                      type="button"
                      onClick={handleSwapMergeRoles}
                      className="py-1 px-2.5 rounded-full bg-white dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 shadow-md text-xs font-display font-bold text-neutral-700 dark:text-zinc-200 flex items-center gap-1 hover:border-rust-500 transition-all active:scale-95"
                      title="Swap Master and Duplicate"
                    >
                      <ArrowLeftRight className="w-3 h-3 text-rust-600 dark:text-rust-400" />
                      <span>Swap Roles</span>
                    </button>
                  </div>
                </div>

                {/* Attribute & Stock Preferences */}
                <div className="p-3 rounded-2xl bg-neutral-50 dark:bg-zinc-850 border border-neutral-200/70 dark:border-zinc-800 space-y-2.5 text-xs">
                  <div className="font-display font-bold text-neutral-800 dark:text-zinc-200">
                    Resolution & Inventory Options:
                  </div>

                  {/* Stock Combination */}
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mergeState.combineStock}
                      onChange={(e) => setMergeState(prev => ({ ...prev, combineStock: e.target.checked }))}
                      className="rounded accent-rust-600 w-3.5 h-3.5"
                    />
                    <span className="text-[11px] text-neutral-700 dark:text-zinc-300">
                      Combine inventory stock: <strong className="text-neutral-900 dark:text-neutral-100">{mergeState.targetProduct.stock || 0}</strong> + <strong className="text-neutral-900 dark:text-neutral-100">{mergeState.sourceProduct.stock || 0}</strong> = <strong className="text-emerald-600 dark:text-emerald-400 font-bold">{((mergeState.targetProduct.stock || 0) + (mergeState.sourceProduct.stock || 0))} units</strong>
                    </span>
                  </label>

                  {/* HSN Code Choice (if different) */}
                  {mergeState.sourceProduct.hsnCode !== mergeState.targetProduct.hsnCode && (
                    <div className="pt-1.5 border-t border-neutral-200/60 dark:border-zinc-800 space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-zinc-400 block">
                        HSN Code Discrepancy:
                      </span>
                      <div className="flex gap-4">
                        <label className="flex items-center gap-1.5 cursor-pointer text-[11px]">
                          <input
                            type="radio"
                            name="hsnChoice"
                            checked={mergeState.chosenHsn === 'target'}
                            onChange={() => setMergeState(prev => ({ ...prev, chosenHsn: 'target' }))}
                            className="accent-rust-600"
                          />
                          <span>Keep Master: <strong className="font-mono">{mergeState.targetProduct.hsnCode || 'N/A'}</strong></span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer text-[11px]">
                          <input
                            type="radio"
                            name="hsnChoice"
                            checked={mergeState.chosenHsn === 'source'}
                            onChange={() => setMergeState(prev => ({ ...prev, chosenHsn: 'source' }))}
                            className="accent-rust-600"
                          />
                          <span>Use Duplicate: <strong className="font-mono">{mergeState.sourceProduct.hsnCode || 'N/A'}</strong></span>
                        </label>
                      </div>
                    </div>
                  )}

                  {/* Selling Price Choice (if different) */}
                  {mergeState.sourceProduct.price !== mergeState.targetProduct.price && (
                    <div className="pt-1.5 border-t border-neutral-200/60 dark:border-zinc-800 space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-zinc-400 block">
                        Selling Price Discrepancy:
                      </span>
                      <div className="flex gap-4">
                        <label className="flex items-center gap-1.5 cursor-pointer text-[11px]">
                          <input
                            type="radio"
                            name="priceChoice"
                            checked={mergeState.chosenPrice === 'target'}
                            onChange={() => setMergeState(prev => ({ ...prev, chosenPrice: 'target' }))}
                            className="accent-rust-600"
                          />
                          <span>Keep Master: <strong>{shopProfile.currency}{mergeState.targetProduct.price}</strong></span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer text-[11px]">
                          <input
                            type="radio"
                            name="priceChoice"
                            checked={mergeState.chosenPrice === 'source'}
                            onChange={() => setMergeState(prev => ({ ...prev, chosenPrice: 'source' }))}
                            className="accent-rust-600"
                          />
                          <span>Use Duplicate: <strong>{shopProfile.currency}{mergeState.sourceProduct.price}</strong></span>
                        </label>
                      </div>
                    </div>
                  )}
                </div>

                {/* Impact Summary Banner */}
                {(() => {
                  const impact = getMergeImpact();
                  return (
                    <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs space-y-1">
                      <div className="flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-200 text-xs">
                        <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        Historical Sales Consolidation:
                      </div>
                      <p className="text-[11px] text-amber-800/90 dark:text-amber-300 leading-snug">
                        {impact.affectedSalesCount > 0 ? (
                          <>
                            <strong>{impact.affectedSalesCount} sales records</strong> across <strong>{impact.affectedReportsCount} daily reports</strong> referencing <em>"{mergeState.sourceProduct.name}"</em> will be permanently reassigned to <strong>"{mergeState.targetProduct.name}"</strong>. Same-day entries will be unified cleanly.
                          </>
                        ) : (
                          <>
                            No historical sales records were found for <em>"{mergeState.sourceProduct.name}"</em>. It will simply be merged and removed from your catalog.
                          </>
                        )}
                      </p>
                    </div>
                  );
                })()}

                {/* Actions */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    disabled={mergeState.isSubmitting}
                    onClick={() => setMergeState(null)}
                    className="py-2.5 px-3 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-zinc-800 dark:hover:bg-zinc-750 text-neutral-800 dark:text-zinc-200 font-display font-semibold text-xs transition-colors"
                  >
                    Cancel
                  </button>

                  <button
                    type="button"
                    disabled={mergeState.isSubmitting || !mergeState.targetProduct}
                    onClick={handleConfirmMerge}
                    className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-rust-700 to-copper-600 text-white font-display font-bold text-xs transition-all shadow-spray-rust flex items-center justify-center gap-1.5 active:scale-95 disabled:opacity-50"
                  >
                    {mergeState.isSubmitting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Merging Data...
                      </>
                    ) : (
                      <>
                        <GitMerge className="w-3.5 h-3.5" />
                        Confirm & Merge Items
                      </>
                    )}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </ModalPortal>
    </div>
  );
};
