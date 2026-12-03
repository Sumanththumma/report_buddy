import React, { useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Plus,
  Trash2,
  ZoomIn,
  ZoomOut,
  GitMerge,
  Tag,
  RefreshCw,
  Check,
  Image as ImageIcon,
  Layers,
  Wrench
} from 'lucide-react';
import { parseDecimalQty, roundQty } from '../utils/productMatcher';
import { roundMoney, tryDeriveCleanQuantity } from '../utils/reconciliation';

const COMMON_CATEGORIES = [
  'Sarees & Fabrics',
  'Blouse Materials',
  'Matching & Fabric',
  'Ethnic Wear',
  'Apparel',
  'Groceries',
  'Electronics',
  'Home & Kitchen',
  'Tailoring & Accessories',
  'General Retail'
];

export const ScanReviewWorkbench = ({
  report,
  setReport,
  imagePreview,
  products,
  shopProfile,
  existingReportForDate,
  mergeMode,
  setMergeMode,
  newItemConfigs,
  setNewItemConfigs,
  onSave,
  onDiscard,
  onRescan,
  onUpdateCatalogPrice
}) => {
  const [zoomLevel, setZoomLevel] = useState(1);
  const [showMobileImage, setShowMobileImage] = useState(false);
  const [expandedRowIdx, setExpandedRowIdx] = useState(null);
  const [highlightMissingCat, setHighlightMissingCat] = useState(false);

  const items = report.items || [];
  const itemsSum = roundMoney(items.reduce((acc, it) => acc + (parseFloat(it.lineTotal) || 0), 0));
  const totalUnits = roundQty(items.reduce((acc, it) => acc + parseDecimalQty(it.quantity, 0), 0));
  const grossDiff = roundMoney((parseFloat(report.grossSales) || 0) - itemsSum);
  const currency = shopProfile.currency || '₹';

  const updateField = (idx, field, val) => {
    const nextItems = [...items];
    const current = { ...nextItems[idx] };

    if (field === 'quantity' || field === 'unitPrice' || field === 'lineTotal' || field === 'taxRate') {
      const num = val === '' ? 0 : (parseFloat(val) || 0);
      current[field] = num;
      if (field === 'quantity' || field === 'unitPrice') {
        const q = field === 'quantity' ? num : parseDecimalQty(current.quantity, 0);
        const p = field === 'unitPrice' ? num : (parseFloat(current.unitPrice) || 0);
        current.lineTotal = roundMoney(q * p);
      }
      // Clear resolved math/price flags when manually edited
      current.flags = (current.flags || []).filter(f => f === 'UNMATCHED');
    } else {
      current[field] = val;
    }

    nextItems[idx] = current;
    const newGross = roundMoney(nextItems.reduce((acc, i) => acc + (parseFloat(i.lineTotal) || 0), 0));
    const newNet = Math.max(0, roundMoney(newGross - (parseFloat(report.discount) || 0)));
    const newUnits = roundQty(nextItems.reduce((acc, i) => acc + parseDecimalQty(i.quantity, 0), 0));

    setReport({
      ...report,
      items: nextItems,
      grossSales: newGross,
      netSales: newNet,
      totalItemsSold: newUnits
    });
  };

  const applyQuickFix = (idx, action) => {
    const item = items[idx];
    const nextItems = [...items];
    const current = { ...item };

    if (action === 'use_catalog_rate' && current.catalogPrice > 0) {
      current.unitPrice = current.catalogPrice;
      const derived = tryDeriveCleanQuantity(current.lineTotal, current.catalogPrice, current.unit);
      if (derived && derived > 0) {
        current.quantity = derived;
      } else {
        current.lineTotal = roundMoney(parseDecimalQty(current.quantity, 1) * current.catalogPrice);
      }
      current.flags = [];
    } else if (action === 'restore_extracted_qty' && current.extractedQuantity) {
      current.quantity = current.extractedQuantity;
      current.lineTotal = roundMoney(current.quantity * (parseFloat(current.unitPrice) || 0));
      current.flags = [];
    } else if (action === 'update_catalog_price' && current.productId && current.extractedUnitPrice > 0) {
      onUpdateCatalogPrice?.(current.productId, current.extractedUnitPrice);
      current.unitPrice = current.extractedUnitPrice;
      current.catalogPrice = current.extractedUnitPrice;
      current.lineTotal = roundMoney(parseDecimalQty(current.quantity, 1) * current.extractedUnitPrice);
      current.flags = [];
    }

    nextItems[idx] = current;
    const newGross = roundMoney(nextItems.reduce((acc, i) => acc + (parseFloat(i.lineTotal) || 0), 0));
    const newNet = Math.max(0, roundMoney(newGross - (parseFloat(report.discount) || 0)));
    const newUnits = roundQty(nextItems.reduce((acc, i) => acc + parseDecimalQty(i.quantity, 0), 0));

    setReport({
      ...report,
      items: nextItems,
      grossSales: newGross,
      netSales: newNet,
      totalItemsSold: newUnits
    });
  };

  const handleLinkToExisting = (idx, targetProdId) => {
    const target = products.find(p => p.id === targetProdId);
    if (!target) return;

    const item = items[idx];
    const rawName = item.rawExtractedName || item.productName;
    const nextItems = [...items];
    const catalogPrice = parseFloat(target.price) || 0;
    const curTotal = parseFloat(item.lineTotal) || 0;
    const curQty = parseDecimalQty(item.quantity, 1);
    const derived = catalogPrice > 0 ? tryDeriveCleanQuantity(curTotal, catalogPrice, target.unit) : null;
    const finalQty = derived || curQty;
    const finalRate = catalogPrice > 0 ? catalogPrice : (parseFloat(item.unitPrice) || 0);
    const finalTotal = curTotal > 0 ? curTotal : roundMoney(finalQty * finalRate);

    nextItems[idx] = {
      ...item,
      productId: target.id,
      productName: target.name,
      hsnCode: target.hsnCode || '999999',
      taxRate: target.taxRate ?? 5,
      unit: target.unit || 'pcs',
      unitPrice: finalRate,
      catalogPrice,
      quantity: finalQty,
      lineTotal: finalTotal,
      isNewProduct: false,
      saveAliasFrom: rawName && rawName.toLowerCase() !== target.name.toLowerCase() ? rawName : null,
      flags: derived ? ['QTY_DERIVED'] : []
    };

    setNewItemConfigs(prev => {
      const copy = { ...prev };
      delete copy[idx];
      return copy;
    });

    const newGross = roundMoney(nextItems.reduce((acc, i) => acc + (parseFloat(i.lineTotal) || 0), 0));
    setReport({
      ...report,
      items: nextItems,
      grossSales: newGross,
      netSales: Math.max(0, roundMoney(newGross - (parseFloat(report.discount) || 0))),
      totalItemsSold: roundQty(nextItems.reduce((acc, i) => acc + parseDecimalQty(i.quantity, 0), 0))
    });
    setExpandedRowIdx(null);
  };

  const handleAddBlankRow = () => {
    const newIdx = items.length;
    const nextItems = [
      ...items,
      {
        productId: null,
        productName: '',
        hsnCode: '5208',
        quantity: 1,
        unit: 'pcs',
        unitPrice: 0,
        lineTotal: 0,
        taxRate: 5,
        isNewProduct: true,
        flags: ['UNMATCHED']
      }
    ];
    setReport({ ...report, items: nextItems });
    setExpandedRowIdx(newIdx);
  };

  const handleRemoveRow = (idx) => {
    const nextItems = items.filter((_, i) => i !== idx);
    const newGross = roundMoney(nextItems.reduce((acc, i) => acc + (parseFloat(i.lineTotal) || 0), 0));
    setReport({
      ...report,
      items: nextItems,
      grossSales: newGross,
      netSales: Math.max(0, roundMoney(newGross - (parseFloat(report.discount) || 0))),
      totalItemsSold: roundQty(nextItems.reduce((acc, i) => acc + parseDecimalQty(i.quantity, 0), 0))
    });
    if (expandedRowIdx === idx) setExpandedRowIdx(null);
  };

  const updateNewConfig = (idx, patch) => {
    setNewItemConfigs(prev => ({
      ...prev,
      [idx]: {
        mode: 'skip', // 'skip' | 'new'
        category: '',
        addToCatalog: false,
        costPrice: Math.round((parseFloat(items[idx]?.unitPrice) || 0) * 0.7),
        stock: 50,
        ...(prev[idx] || {}),
        ...patch
      }
    }));
  };

  const missingCategoryIndices = items
    .map((_, idx) => idx)
    .filter(idx => {
      const cfg = newItemConfigs[idx];
      return cfg?.addToCatalog && !cfg?.category?.trim();
    });

  const handleTriggerSave = () => {
    if (missingCategoryIndices.length > 0) {
      setHighlightMissingCat(true);
      setExpandedRowIdx(missingCategoryIndices[0]);
      return;
    }
    onSave();
  };

  const flaggedCount = items.filter(it => (it.flags || []).length > 0).length;

  return (
    <div className="space-y-5 pb-28">
      {/* Top Action Header */}
      <div className="ledger-card rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display font-bold text-base text-neutral-900 dark:text-zinc-100">
                Verify Extracted Slip
              </h2>
              {report.documentType && (
                <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-neutral-100 dark:bg-zinc-800 text-neutral-600 dark:text-zinc-300 border border-neutral-200 dark:border-zinc-700">
                  {report.documentType.replace(/_/g, ' ')}
                </span>
              )}
              {flaggedCount > 0 && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300/70 dark:border-amber-800/60">
                  {flaggedCount} item{flaggedCount > 1 ? 's' : ''} need quick check
                </span>
              )}
            </div>
            <p className="text-xs text-neutral-500 dark:text-zinc-400 mt-0.5">
              Catalog prices are automatically enforced for matched items; decimal quantities are preserved.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {imagePreview && (
            <button
              type="button"
              onClick={() => setShowMobileImage(v => !v)}
              className="lg:hidden px-3 py-2 rounded-xl border border-neutral-200 dark:border-zinc-700 text-xs font-semibold text-neutral-700 dark:text-zinc-200 flex items-center gap-1.5"
            >
              <ImageIcon className="w-4 h-4" />
              {showMobileImage ? 'Hide Photo' : 'View Photo'}
            </button>
          )}
          <button
            type="button"
            onClick={onRescan}
            className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-zinc-700 text-xs font-semibold text-neutral-700 dark:text-zinc-300 hover:bg-neutral-100 dark:hover:bg-zinc-800 flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Re-scan
          </button>
          <button
            type="button"
            onClick={onDiscard}
            className="px-3 py-2 rounded-xl text-xs font-semibold text-neutral-500 hover:text-red-600 dark:hover:text-red-400"
          >
            Discard
          </button>
        </div>
      </div>

      {/* Split-Screen Workbench Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT PANE: Receipt Image + Report Metadata */}
        <div className={`lg:col-span-4 space-y-4 lg:sticky lg:top-24 ${imagePreview || showMobileImage ? '' : ''}`}>
          {imagePreview && (
            <div className={`${showMobileImage ? 'block' : 'hidden lg:block'} ledger-card rounded-2xl overflow-hidden`}>
              <div className="px-4 py-2.5 border-b border-neutral-200/70 dark:border-zinc-800 flex items-center justify-between bg-neutral-50/70 dark:bg-zinc-900/60">
                <span className="text-xs font-semibold text-neutral-700 dark:text-zinc-300">Original Slip</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setZoomLevel(z => Math.max(1, Number((z - 0.5).toFixed(1))))}
                    className="p-1.5 rounded-lg hover:bg-neutral-200/70 dark:hover:bg-zinc-800 text-neutral-600 dark:text-zinc-300"
                    title="Zoom Out"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-xs font-mono text-neutral-500 px-1">{zoomLevel}x</span>
                  <button
                    type="button"
                    onClick={() => setZoomLevel(z => Math.min(2.5, Number((z + 0.5).toFixed(1))))}
                    className="p-1.5 rounded-lg hover:bg-neutral-200/70 dark:hover:bg-zinc-800 text-neutral-600 dark:text-zinc-300"
                    title="Zoom In"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="bg-neutral-950 max-h-[380px] overflow-auto p-2 flex items-start justify-center">
                <img
                  src={imagePreview}
                  alt="Scanned slip"
                  style={{ transform: `scale(${zoomLevel})`, transformOrigin: 'top center' }}
                  className="max-w-full rounded-lg transition-transform duration-150"
                />
              </div>
            </div>
          )}

          {/* Report Totals & Payment Breakdown */}
          <div className="ledger-card rounded-2xl p-4 space-y-4">
            <h3 className="font-display font-bold text-sm text-neutral-900 dark:text-zinc-100">
              Report Totals & Tender
            </h3>

            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-neutral-500 dark:text-zinc-400 mb-1">Sales Date</label>
                <input
                  type="date"
                  value={report.date || ''}
                  onChange={(e) => setReport({ ...report, date: e.target.value })}
                  className="ledger-input font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-500 dark:text-zinc-400 mb-1">Report #</label>
                <input
                  type="text"
                  value={report.reportNumber || ''}
                  onChange={(e) => setReport({ ...report, reportNumber: e.target.value })}
                  className="ledger-input font-mono font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-500 dark:text-zinc-400 mb-1">Gross ({currency})</label>
                <input
                  type="number"
                  step="0.01"
                  value={report.grossSales ?? 0}
                  onChange={(e) => {
                    const g = parseFloat(e.target.value) || 0;
                    setReport({ ...report, grossSales: g, netSales: Math.max(0, roundMoney(g - (report.discount || 0))) });
                  }}
                  className="ledger-input font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-500 dark:text-zinc-400 mb-1">Net Sales ({currency})</label>
                <input
                  type="number"
                  step="0.01"
                  value={report.netSales ?? 0}
                  onChange={(e) => setReport({ ...report, netSales: parseFloat(e.target.value) || 0 })}
                  className="ledger-input font-bold tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-neutral-100 dark:border-zinc-800">
              {['cash', 'upi', 'card'].map(mode => (
                <div key={mode}>
                  <label className="block text-xs font-medium text-neutral-500 dark:text-zinc-400 uppercase mb-1">
                    {mode}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={report.paymentBreakdown?.[mode] ?? 0}
                    onChange={(e) =>
                      setReport({
                        ...report,
                        paymentBreakdown: {
                          ...(report.paymentBreakdown || {}),
                          [mode]: parseFloat(e.target.value) || 0
                        }
                      })
                    }
                    className="ledger-input px-2.5 py-1.5 text-sm font-semibold tabular-nums"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT PANE: Unified Interactive Verification Table */}
        <div className={`${imagePreview ? 'lg:col-span-8' : 'lg:col-span-8'} ledger-card rounded-2xl overflow-hidden`}>
          <div className="px-4 sm:px-5 py-3.5 border-b border-neutral-200/80 dark:border-zinc-800 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-sm text-neutral-900 dark:text-zinc-100">
                Line Items ({items.length}) • Total Qty: <span className="tabular-nums">{totalUnits}</span>
              </h3>
              <p className="text-xs text-neutral-500 dark:text-zinc-400">
                Edit quantities/prices inline or resolve flagged items in place.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddBlankRow}
              className="px-3 py-1.5 rounded-xl bg-neutral-100 dark:bg-zinc-800 hover:bg-neutral-200 dark:hover:bg-zinc-700 text-xs font-semibold text-neutral-800 dark:text-zinc-200 flex items-center gap-1.5 border border-neutral-200 dark:border-zinc-700"
            >
              <Plus className="w-3.5 h-3.5 text-rust-600 dark:text-rust-400" />
              Add Row
            </button>
          </div>

          {items.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto" />
              <p className="font-display font-bold text-sm text-neutral-900 dark:text-zinc-100">No items extracted</p>
              <p className="text-xs text-neutral-500 dark:text-zinc-400">Add a line item manually or re-scan a clearer image.</p>
              <button
                type="button"
                onClick={handleAddBlankRow}
                className="px-4 py-2 rounded-xl bg-rust-600 text-white text-xs font-semibold"
              >
                + Add Item
              </button>
            </div>
          ) : (
            <div className="divide-y divide-neutral-200/70 dark:divide-zinc-800/80">
              {items.map((item, idx) => {
                const flags = item.flags || [];
                const isDerivedQty = flags.includes('QTY_DERIVED');
                const isPriceMismatch = flags.includes('PRICE_MISMATCH') || flags.includes('MATH_MISMATCH');
                const isUnmatched = !item.productId;
                const cfg = newItemConfigs[idx] || {};
                const isExpanded = expandedRowIdx === idx;

                return (
                  <div
                    key={idx}
                    className={`p-3.5 sm:p-4 transition-colors ${
                      isPriceMismatch
                        ? 'bg-amber-50/40 dark:bg-amber-950/15'
                        : isExpanded
                          ? 'bg-neutral-50/80 dark:bg-zinc-900/70'
                          : 'hover:bg-neutral-50/50 dark:hover:bg-zinc-900/40'
                    }`}
                  >
                    {/* Main Row Controls */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                      {/* Item Name & Status Pill */}
                      <div className="sm:col-span-5 space-y-1.5">
                        <input
                          type="text"
                          value={item.productName || ''}
                          onChange={(e) => updateField(idx, 'productName', e.target.value)}
                          placeholder="Product name..."
                          className="ledger-input py-1.5 text-sm font-semibold"
                        />
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {!isUnmatched && flags.length === 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                              <Check className="w-3 h-3" /> Catalog ({item.hsnCode})
                            </span>
                          )}
                          {isDerivedQty && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/60">
                              <Sparkles className="w-3 h-3" /> Derived {item.quantity} {item.unit} (was {item.extractedQuantity})
                            </span>
                          )}
                          {isPriceMismatch && (
                            <button
                              type="button"
                              onClick={() => setExpandedRowIdx(isExpanded ? null : idx)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-800"
                            >
                              <AlertTriangle className="w-3 h-3" />
                              {item.extractedUnitPrice > 0 && item.catalogPrice > 0
                                ? `Slip ${currency}${item.extractedUnitPrice} vs Catalog ${currency}${item.catalogPrice}`
                                : 'Math check needed'}
                            </button>
                          )}
                          {isUnmatched && (
                            <button
                              type="button"
                              onClick={() => setExpandedRowIdx(isExpanded ? null : idx)}
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                                cfg.addToCatalog
                                  ? 'bg-rust-50 dark:bg-rust-950/60 text-rust-700 dark:text-rust-300 border-rust-300 dark:border-rust-800'
                                  : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800'
                              }`}
                            >
                              <Wrench className="w-3 h-3" />
                              {cfg.addToCatalog
                                ? `New (${cfg.category || 'Category needed'})`
                                : item.suggestedProduct
                                  ? `Similar: ${item.suggestedProduct.name} (${item.suggestedSimilarity}%)`
                                  : 'Unmatched • Resolve'}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Qty & Unit */}
                      <div className="sm:col-span-2">
                        <label className="sm:hidden text-xs text-neutral-500">Qty ({item.unit})</label>
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={item.quantity ?? 1}
                            onChange={(e) => updateField(idx, 'quantity', e.target.value)}
                            className="ledger-input py-1.5 px-2 text-center font-semibold tabular-nums"
                          />
                          <span className="text-xs font-mono text-neutral-500 dark:text-zinc-400 shrink-0">
                            {item.unit || 'pcs'}
                          </span>
                        </div>
                      </div>

                      {/* Rate */}
                      <div className="sm:col-span-2">
                        <label className="sm:hidden text-xs text-neutral-500">Rate ({currency})</label>
                        <input
                          type="number"
                          step="0.01"
                          value={item.unitPrice ?? 0}
                          onChange={(e) => updateField(idx, 'unitPrice', e.target.value)}
                          className="ledger-input py-1.5 px-2 font-semibold tabular-nums"
                          title="Unit Rate"
                        />
                      </div>

                      {/* Line Total + Delete */}
                      <div className="sm:col-span-3 flex items-center justify-between gap-2">
                        <div className="flex-1">
                          <label className="sm:hidden text-xs text-neutral-500">Line Total ({currency})</label>
                          <input
                            type="number"
                            step="0.01"
                            value={item.lineTotal ?? 0}
                            onChange={(e) => updateField(idx, 'lineTotal', e.target.value)}
                            className="ledger-input py-1.5 px-2 font-bold tabular-nums text-right"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(idx)}
                          className="p-2 rounded-lg text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                          title="Remove item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Inline Resolution Panel (only opened when needed) */}
                    {isExpanded && (
                      <div className="mt-3 p-3.5 rounded-xl bg-white dark:bg-zinc-900 border border-neutral-200 dark:border-zinc-700/80 space-y-3">
                        {/* Quick Fix Options for Matched Flagged Items */}
                        {!isUnmatched && (isPriceMismatch || isDerivedQty) && (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-neutral-600 dark:text-zinc-300">Quick Resolve:</span>
                            {item.catalogPrice > 0 && (
                              <button
                                type="button"
                                onClick={() => applyQuickFix(idx, 'use_catalog_rate')}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                              >
                                Apply Catalog Rate ({currency}{item.catalogPrice})
                              </button>
                            )}
                            {item.extractedUnitPrice > 0 && item.productId && (
                              <button
                                type="button"
                                onClick={() => applyQuickFix(idx, 'update_catalog_price')}
                                className="px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-zinc-800 hover:bg-neutral-200 text-xs font-semibold text-neutral-800 dark:text-zinc-200 border border-neutral-200 dark:border-zinc-700"
                              >
                                Update Catalog Price to {currency}{item.extractedUnitPrice}
                              </button>
                            )}
                            {item.extractedQuantity && isDerivedQty && (
                              <button
                                type="button"
                                onClick={() => applyQuickFix(idx, 'restore_extracted_qty')}
                                className="px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-zinc-800 text-xs font-semibold text-neutral-700 dark:text-zinc-300"
                              >
                                Keep Slip Qty ({item.extractedQuantity})
                              </button>
                            )}
                          </div>
                        )}

                        {/* Unmatched Item: Map as Alias OR Save as New Catalog Item */}
                        {isUnmatched && (
                          <div className="space-y-3">
                            {item.suggestedProduct && (
                              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60">
                                <span className="text-xs text-amber-900 dark:text-amber-200">
                                  Possible match: <strong>{item.suggestedProduct.name}</strong> ({item.suggestedSimilarity}% similar, {currency}{item.suggestedProduct.price}/{item.suggestedProduct.unit})
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleLinkToExisting(idx, item.suggestedProduct.id)}
                                  className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                                >
                                  Link & Save Alias
                                </button>
                              </div>
                            )}

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              {/* Option A: Map to Existing Catalog Product */}
                              <div className="p-3 rounded-xl bg-neutral-50 dark:bg-zinc-850 border border-neutral-200/80 dark:border-zinc-800 space-y-2">
                                <label className="text-xs font-bold text-neutral-800 dark:text-zinc-200 flex items-center gap-1.5">
                                  <GitMerge className="w-3.5 h-3.5 text-rust-600" />
                                  Map to Existing Catalog Item (saves alias)
                                </label>
                                <select
                                  value=""
                                  onChange={(e) => e.target.value && handleLinkToExisting(idx, e.target.value)}
                                  className="ledger-input text-xs py-2"
                                >
                                  <option value="">-- Choose catalog product to link --</option>
                                  {products.map(p => (
                                    <option key={p.id} value={p.id}>
                                      {p.name} ({currency}{p.price}/{p.unit}, HSN {p.hsnCode})
                                    </option>
                                  ))}
                                </select>
                              </div>

                              {/* Option B: Save as New Catalog Product */}
                              <div className="p-3 rounded-xl bg-neutral-50 dark:bg-zinc-850 border border-neutral-200/80 dark:border-zinc-800 space-y-2">
                                <label className="flex items-center gap-2 text-xs font-bold text-neutral-800 dark:text-zinc-200 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(cfg.addToCatalog)}
                                    onChange={(e) => updateNewConfig(idx, { addToCatalog: e.target.checked })}
                                    className="rounded accent-rust-600 w-4 h-4"
                                  />
                                  <span>Add as New Product in Catalog</span>
                                </label>

                                {cfg.addToCatalog && (
                                  <div className="space-y-2 pt-1">
                                    <input
                                      type="text"
                                      list="scan-cat-list"
                                      value={cfg.category || ''}
                                      onChange={(e) => updateNewConfig(idx, { category: e.target.value })}
                                      placeholder="Category (required, e.g. Matching & Fabric)"
                                      className={`ledger-input text-xs py-1.5 ${
                                        highlightMissingCat && !cfg.category?.trim() ? 'border-red-500 ring-1 ring-red-400' : ''
                                      }`}
                                    />
                                    <datalist id="scan-cat-list">
                                      {COMMON_CATEGORIES.map(c => <option key={c} value={c} />)}
                                    </datalist>
                                    <div className="grid grid-cols-3 gap-2">
                                      <input
                                        type="text"
                                        value={item.hsnCode || ''}
                                        onChange={(e) => updateField(idx, 'hsnCode', e.target.value)}
                                        placeholder="HSN"
                                        className="ledger-input text-xs py-1.5 font-mono"
                                      />
                                      <select
                                        value={item.unit || 'pcs'}
                                        onChange={(e) => updateField(idx, 'unit', e.target.value)}
                                        className="ledger-input text-xs py-1.5"
                                      >
                                        <option value="pcs">pcs</option>
                                        <option value="mtr">mtr</option>
                                        <option value="kg">kg</option>
                                        <option value="roll">roll</option>
                                        <option value="pair">pair</option>
                                      </select>
                                      <select
                                        value={item.taxRate ?? 5}
                                        onChange={(e) => updateField(idx, 'taxRate', e.target.value)}
                                        className="ledger-input text-xs py-1.5"
                                      >
                                        <option value="0">0% GST</option>
                                        <option value="5">5% GST</option>
                                        <option value="12">12% GST</option>
                                        <option value="18">18% GST</option>
                                      </select>
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Sticky Reconciliation & Save Footer */}
          <div className="p-4 sm:p-5 bg-neutral-50/90 dark:bg-zinc-900/90 border-t border-neutral-200 dark:border-zinc-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <div className="flex items-center gap-4 flex-wrap">
                <div>
                  <span className="text-xs text-neutral-500 dark:text-zinc-400 block">Items Sum</span>
                  <span className="font-display font-bold text-neutral-900 dark:text-zinc-100 tabular-nums">
                    {currency}{itemsSum.toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-neutral-500 dark:text-zinc-400 block">Slip Gross</span>
                  <span className="font-display font-bold text-neutral-900 dark:text-zinc-100 tabular-nums">
                    {currency}{(parseFloat(report.grossSales) || 0).toLocaleString()}
                  </span>
                </div>
                {Math.abs(grossDiff) > 1 && (
                  <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                    Variance: {grossDiff > 0 ? '+' : ''}{currency}{grossDiff}
                  </span>
                )}
              </div>

              {missingCategoryIndices.length > 0 && (
                <span className="text-xs font-semibold text-red-600 dark:text-red-400">
                  {missingCategoryIndices.length} new product{missingCategoryIndices.length > 1 ? 's' : ''} missing category
                </span>
              )}
            </div>

            {/* Same-Date Conflict Resolution Banner */}
            {existingReportForDate && (
              <div className="p-3.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-amber-600" />
                    A Z-Report already exists for {report.date} ({currency}{existingReportForDate.netSales?.toLocaleString()})
                  </p>
                  <p className="text-xs text-amber-800/80 dark:text-amber-300/80">
                    Choose whether to add these items into that day or replace the existing report.
                  </p>
                </div>

                <div className="inline-flex p-1 rounded-xl bg-white dark:bg-zinc-900 border border-amber-200 dark:border-zinc-700 shrink-0">
                  <button
                    type="button"
                    onClick={() => setMergeMode('merge')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      mergeMode === 'merge'
                        ? 'bg-rust-600 text-white shadow-xs'
                        : 'text-neutral-600 dark:text-zinc-300 hover:text-neutral-900'
                    }`}
                  >
                    Merge into Day
                  </button>
                  <button
                    type="button"
                    onClick={() => setMergeMode('replace')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      mergeMode === 'replace'
                        ? 'bg-neutral-900 dark:bg-zinc-100 text-white dark:text-zinc-900 shadow-xs'
                        : 'text-neutral-600 dark:text-zinc-300 hover:text-neutral-900'
                    }`}
                  >
                    Replace Day
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleTriggerSave}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-rust-700 via-rust-600 to-copper-600 hover:from-rust-600 hover:to-copper-500 text-white font-display font-bold text-sm shadow-spray-rust flex items-center justify-center gap-2 transition-all active:scale-[0.99]"
            >
              <Check className="w-4 h-4 stroke-[2.5]" />
              {existingReportForDate && mergeMode === 'merge'
                ? `Merge & Update ${report.date} Z-Report`
                : `Confirm & Save Z-Report`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
