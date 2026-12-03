import React, { useState, useEffect } from 'react';
import { ModalPortal } from './ModalPortal';
import { useApp } from '../context/AppContext';
import {
  X,
  GitMerge,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  ArrowRight,
  ArrowLeftRight,
  Check,
  Tag
} from 'lucide-react';

export const CatalogReconciliationModal = ({ isOpen, onClose }) => {
  const {
    products,
    shopProfile,
    auditReconciliation,
    applyReconciliation,
    showToast
  } = useApp();

  const [isLoading, setIsLoading] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [audit, setAudit] = useState({
    catalogDuplicates: [],
    unlinkedAliases: [],
    itemFixes: [],
    totalIssues: 0
  });
  const [activeTab, setActiveTab] = useState('duplicates'); // 'duplicates' | 'aliases' | 'fixes'

  // Selection states
  const [selectedDuplicates, setSelectedDuplicates] = useState({}); // dupId -> { checked, sourceId, targetId }
  const [selectedAliases, setSelectedAliases] = useState({}); // aliasId -> { checked, productId }
  const [selectedFixes, setSelectedFixes] = useState(new Set());

  const currency = shopProfile?.currency || '₹';

  const loadAudit = async () => {
    setIsLoading(true);
    try {
      const data = await auditReconciliation();
      setAudit(data || { catalogDuplicates: [], unlinkedAliases: [], itemFixes: [], totalIssues: 0 });

      const dupState = {};
      (data?.catalogDuplicates || []).forEach(d => {
        dupState[d.id] = {
          checked: d.conflictType === 'WORD_SWAP' || d.conflictType === 'EXACT_DUP',
          sourceId: d.product2.id,
          targetId: d.product1.id
        };
      });
      setSelectedDuplicates(dupState);

      const aliasState = {};
      (data?.unlinkedAliases || []).forEach(a => {
        aliasState[a.id] = {
          checked: a.similarity >= 70,
          productId: a.targetProduct?.id || ''
        };
      });
      setSelectedAliases(aliasState);

      const fixIds = new Set(
        (data?.itemFixes || [])
          .filter(f => f.reason === 'TRUNCATED_DECIMAL_QTY' || f.reason === 'TAX_CONFLICT')
          .map(f => f.id)
      );
      setSelectedFixes(fixIds);

      // Default to first tab that has items
      if ((data?.catalogDuplicates || []).length > 0) setActiveTab('duplicates');
      else if ((data?.unlinkedAliases || []).length > 0) setActiveTab('aliases');
      else setActiveTab('fixes');
    } catch (err) {
      showToast('Failed to scan catalog conflicts: ' + err.message, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadAudit();
    }
  }, [isOpen]);

  const handleApply = async () => {
    const duplicateMerges = Object.values(selectedDuplicates)
      .filter(d => d.checked && d.sourceId && d.targetId && d.sourceId !== d.targetId)
      .map(d => ({
        sourceProductId: d.sourceId,
        targetProductId: d.targetId,
        options: { combineStock: true }
      }));

    const aliasLinks = (audit.unlinkedAliases || [])
      .filter(a => selectedAliases[a.id]?.checked && selectedAliases[a.id]?.productId)
      .map(a => ({
        aliasName: a.rawName,
        productId: selectedAliases[a.id].productId,
        reassignHistorical: true
      }));

    const itemFixIds = Array.from(selectedFixes);

    if (duplicateMerges.length === 0 && aliasLinks.length === 0 && itemFixIds.length === 0) {
      showToast('Select at least one item to reconcile.', 'error');
      return;
    }

    setIsApplying(true);
    try {
      const res = await applyReconciliation({ duplicateMerges, aliasLinks, itemFixIds });
      if (res?.audit) {
        await loadAudit();
      } else {
        onClose();
      }
    } catch (err) {
      showToast('Reconciliation failed: ' + err.message, 'error');
    } finally {
      setIsApplying(false);
    }
  };

  const totalSelectedCount =
    Object.values(selectedDuplicates).filter(d => d.checked).length +
    Object.values(selectedAliases).filter(a => a.checked).length +
    selectedFixes.size;

  return (
    <ModalPortal isOpen={isOpen} onClose={onClose} backdropClassName="bg-black/60 backdrop-blur-sm" closeOnBackdropClick>
      <div className="bg-white dark:bg-zinc-900 border border-neutral-200 dark:border-zinc-800 rounded-3xl max-w-3xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[88vh] animate-scale-up">
        {/* Header */}
        <div className="px-6 py-4 border-b border-neutral-200/80 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display font-bold text-base text-neutral-900 dark:text-zinc-100">
                Catalog & Historical Conflict Audit
              </h3>
              <p className="text-xs text-neutral-500 dark:text-zinc-400">
                Preview and confirm fixes for duplicate items, unlinked receipt aliases, and truncated quantities or price drift.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-neutral-400 hover:text-neutral-700 dark:hover:text-zinc-200 hover:bg-neutral-100 dark:hover:bg-zinc-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="px-6 py-2.5 border-b border-neutral-200/70 dark:border-zinc-800 bg-neutral-50/70 dark:bg-zinc-950/40 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('duplicates')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
              activeTab === 'duplicates'
                ? 'bg-white dark:bg-zinc-800 text-neutral-900 dark:text-zinc-100 shadow-2xs border border-neutral-200 dark:border-zinc-700'
                : 'text-neutral-600 dark:text-zinc-400 hover:text-neutral-900'
            }`}
          >
            <span>Duplicate Products</span>
            <span className="px-1.5 py-0.5 rounded-full text-[11px] bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-bold">
              {audit.catalogDuplicates.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('aliases')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
              activeTab === 'aliases'
                ? 'bg-white dark:bg-zinc-800 text-neutral-900 dark:text-zinc-100 shadow-2xs border border-neutral-200 dark:border-zinc-700'
                : 'text-neutral-600 dark:text-zinc-400 hover:text-neutral-900'
            }`}
          >
            <span>Unlinked Aliases</span>
            <span className="px-1.5 py-0.5 rounded-full text-[11px] bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 font-bold">
              {audit.unlinkedAliases.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('fixes')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
              activeTab === 'fixes'
                ? 'bg-white dark:bg-zinc-800 text-neutral-900 dark:text-zinc-100 shadow-2xs border border-neutral-200 dark:border-zinc-700'
                : 'text-neutral-600 dark:text-zinc-400 hover:text-neutral-900'
            }`}
          >
            <span>Price & Qty Fixes</span>
            <span className="px-1.5 py-0.5 rounded-full text-[11px] bg-rust-100 dark:bg-rust-950 text-rust-800 dark:text-rust-300 font-bold">
              {audit.itemFixes.length}
            </span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {isLoading ? (
            <div className="py-14 flex flex-col items-center justify-center text-neutral-500 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-rust-600" />
              <span className="text-sm font-medium">Auditing catalog & historical reports...</span>
            </div>
          ) : audit.totalIssues === 0 ? (
            <div className="py-14 text-center space-y-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
              <p className="font-display font-bold text-base text-neutral-900 dark:text-zinc-100">
                Everything is clean & reconciled!
              </p>
              <p className="text-sm text-neutral-500 dark:text-zinc-400">
                No duplicate products, unlinked receipt aliases, or price/quantity conflicts were found.
              </p>
            </div>
          ) : (
            <>
              {/* TAB 1: DUPLICATES */}
              {activeTab === 'duplicates' && (
                audit.catalogDuplicates.length === 0 ? (
                  <p className="text-sm text-neutral-500 text-center py-8">No duplicate catalog products detected.</p>
                ) : (
                  audit.catalogDuplicates.map(dup => {
                    const sel = selectedDuplicates[dup.id] || { checked: false, sourceId: dup.product2.id, targetId: dup.product1.id };
                    const sourceProd = sel.sourceId === dup.product1.id ? dup.product1 : dup.product2;
                    const targetProd = sel.targetId === dup.product1.id ? dup.product1 : dup.product2;

                    return (
                      <div key={dup.id} className="p-4 rounded-2xl border border-neutral-200 dark:border-zinc-800 bg-neutral-50/70 dark:bg-zinc-950/40 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <label className="flex items-start gap-3 cursor-pointer flex-1">
                            <input
                              type="checkbox"
                              checked={sel.checked}
                              onChange={(e) => setSelectedDuplicates(prev => ({
                                ...prev,
                                [dup.id]: { ...sel, checked: e.target.checked }
                              }))}
                              className="mt-1 rounded accent-rust-600 w-4 h-4"
                            />
                            <div className="space-y-1 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                                  {dup.conflictType.replace('_', ' ')} • {dup.similarity}%
                                </span>
                                {dup.priceDiff && (
                                  <span className="text-xs text-red-600 dark:text-red-400 font-semibold">Price differs</span>
                                )}
                                {dup.taxDiff && (
                                  <span className="text-xs text-red-600 dark:text-red-400 font-semibold">GST differs</span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-sm">
                                <span className="line-through text-neutral-500">{sourceProd.name} ({currency}{sourceProd.price}, {sourceProd.taxRate}% GST)</span>
                                <ArrowRight className="w-4 h-4 text-rust-600" />
                                <span className="font-bold text-neutral-900 dark:text-zinc-100">{targetProd.name} ({currency}{targetProd.price}, {targetProd.taxRate}% GST)</span>
                              </div>
                            </div>
                          </label>

                          <button
                            type="button"
                            onClick={() => setSelectedDuplicates(prev => ({
                              ...prev,
                              [dup.id]: { ...sel, sourceId: sel.targetId, targetId: sel.sourceId }
                            }))}
                            className="px-2.5 py-1.5 rounded-xl border border-neutral-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold flex items-center gap-1 hover:border-rust-500"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5 text-rust-600" />
                            Swap
                          </button>
                        </div>
                      </div>
                    );
                  })
                )
              )}

              {/* TAB 2: UNLINKED ALIASES */}
              {activeTab === 'aliases' && (
                audit.unlinkedAliases.length === 0 ? (
                  <p className="text-sm text-neutral-500 text-center py-8">All receipt item names are cleanly linked.</p>
                ) : (
                  audit.unlinkedAliases.map(al => {
                    const sel = selectedAliases[al.id] || { checked: false, productId: al.targetProduct?.id || '' };
                    return (
                      <div key={al.id} className="p-4 rounded-2xl border border-neutral-200 dark:border-zinc-800 bg-neutral-50/70 dark:bg-zinc-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <label className="flex items-start gap-3 cursor-pointer flex-1">
                          <input
                            type="checkbox"
                            checked={sel.checked}
                            onChange={(e) => setSelectedAliases(prev => ({
                              ...prev,
                              [al.id]: { ...sel, checked: e.target.checked }
                            }))}
                            className="mt-1 rounded accent-rust-600 w-4 h-4"
                          />
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono font-bold text-sm text-neutral-900 dark:text-zinc-100">{al.rawName}</span>
                              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300">
                                {al.occurrences} row{al.occurrences > 1 ? 's' : ''} • {al.similarity}% match
                              </span>
                            </div>
                            <p className="text-xs text-neutral-500 dark:text-zinc-400">
                              Appears on: {al.reportDates.slice(0, 4).join(', ')}{al.reportDates.length > 4 ? '...' : ''}
                            </p>
                          </div>
                        </label>

                        <select
                          value={sel.productId}
                          onChange={(e) => setSelectedAliases(prev => ({
                            ...prev,
                            [al.id]: { ...sel, productId: e.target.value }
                          }))}
                          className="ledger-input sm:w-64 text-xs py-2"
                        >
                          <option value="">-- Target Catalog Item --</option>
                          {products.map(p => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({currency}{p.price}/{p.unit})
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })
                )
              )}

              {/* TAB 3: ITEM PRICE & QTY FIXES */}
              {activeTab === 'fixes' && (
                audit.itemFixes.length === 0 ? (
                  <p className="text-sm text-neutral-500 text-center py-8">No historical price or decimal quantity anomalies found.</p>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-xs font-semibold text-neutral-500 dark:text-zinc-400">
                        {selectedFixes.size} of {audit.itemFixes.length} fixes selected
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedFixes.size === audit.itemFixes.length) {
                            setSelectedFixes(new Set());
                          } else {
                            setSelectedFixes(new Set(audit.itemFixes.map(f => f.id)));
                          }
                        }}
                        className="text-xs font-semibold text-rust-600 hover:text-rust-700"
                      >
                        {selectedFixes.size === audit.itemFixes.length ? 'Deselect All' : 'Select All'}
                      </button>
                    </div>

                    {audit.itemFixes.map(fix => {
                      const isChecked = selectedFixes.has(fix.id);
                      return (
                        <label
                          key={fix.id}
                          className="p-3.5 rounded-2xl border border-neutral-200 dark:border-zinc-800 bg-neutral-50/70 dark:bg-zinc-950/40 flex items-start gap-3 cursor-pointer hover:border-neutral-300 dark:hover:border-zinc-700"
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              setSelectedFixes(prev => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(fix.id);
                                else next.delete(fix.id);
                                return next;
                              });
                            }}
                            className="mt-1 rounded accent-rust-600 w-4 h-4"
                          />
                          <div className="flex-1 space-y-1 text-sm">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-neutral-900 dark:text-zinc-100">{fix.productName}</span>
                                <span className="font-mono text-xs text-neutral-500">{fix.date}</span>
                              </div>
                              <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                                fix.reason === 'TRUNCATED_DECIMAL_QTY'
                                  ? 'bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300'
                                  : 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                              }`}>
                                {fix.reason.replace(/_/g, ' ')}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                              <span className="px-2 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300">
                                Before: {fix.before.quantity} {fix.unit} @ {currency}{fix.before.unitPrice} = {currency}{fix.before.lineTotal} ({fix.before.taxRate}% GST)
                              </span>
                              <ArrowRight className="w-3.5 h-3.5 text-neutral-400" />
                              <span className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold">
                                After: {fix.after.quantity} {fix.unit} @ {currency}{fix.after.unitPrice} = {currency}{fix.after.lineTotal} ({fix.after.taxRate}% GST)
                              </span>
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-neutral-200/80 dark:border-zinc-800 bg-neutral-50/70 dark:bg-zinc-950/40 flex items-center justify-between gap-3">
          <span className="text-xs text-neutral-500 dark:text-zinc-400">
            {totalSelectedCount} change{totalSelectedCount === 1 ? '' : 's'} queued
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-zinc-700 text-xs font-semibold text-neutral-700 dark:text-zinc-300"
            >
              Close
            </button>
            <button
              type="button"
              disabled={isApplying || totalSelectedCount === 0}
              onClick={handleApply}
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-rust-700 to-copper-600 text-white text-xs font-bold shadow-spray-rust flex items-center gap-1.5 disabled:opacity-50"
            >
              {isApplying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              Apply Selected Fixes
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
