import React, { useState, useRef } from 'react';
import { useApp } from '../context/AppContext';
import {
  Camera,
  Upload,
  FileText,
  Sparkles,
  AlertCircle,
  Loader2,
  Key,
  Wand2,
  Calendar,
  X,
  CheckCircle2,
  Layers
} from 'lucide-react';
import {
  fileToBase64,
  extractZReportWithGemini,
  parseReceiptWithSmartHeuristic
} from '../services/geminiService';
import { reconcileScannedReport } from '../utils/reconciliation';
import { ScanReviewWorkbench } from './ScanReviewWorkbench';

const RECEIPT_NOISE_TERMS = new Set([
  'subtotal', 'sub total', 'total', 'grand total', 'net total', 'gross total',
  'gross sales', 'net sales', 'net amount', 'total sales', 'total amount',
  'cash', 'upi', 'card', 'change', 'discount', 'gst', 'tax', 'cgst', 'sgst', 'igst',
  'vat', 'round off', 'round', 'balance', 'items', 'item count', 'tender',
  'taxable', 'bill no', 'invoice', 'thank you', 'date', 'time', 'plu',
  'dept', 'department', 'void', 'refund', 'no sale', 'pos', 'register',
  'summary', 'report', 'operator', 'cashier', 'terminal', 'customer', 'item', 'credit', 'debit'
]);

export const isReceiptNoise = (name) => {
  if (!name || typeof name !== 'string') return true;
  const clean = name.trim().toLowerCase();
  if (clean.length < 2) return true;
  if (RECEIPT_NOISE_TERMS.has(clean)) return true;
  return Array.from(RECEIPT_NOISE_TERMS).some(term => {
    const regex = new RegExp(`^${term}$|^${term}\\s+|\\s+${term}$`, 'i');
    return regex.test(clean);
  });
};

export const AIScanTab = ({ onOpenSettings }) => {
  const {
    geminiApiKey,
    products,
    productAliases,
    zReports,
    updateProduct,
    addOrUpdateZReport,
    shopProfile,
    showToast,
    setActiveTab,
    selectedJournalDate,
    setSelectedJournalDate
  } = useApp();

  const [scanMode, setScanMode] = useState('camera');
  const [imagePreview, setImagePreview] = useState(null);
  const [rawText, setRawText] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState(null);
  const [extractedZReport, setExtractedZReport] = useState(null);
  const [newItemConfigs, setNewItemConfigs] = useState({});
  const [mergeMode, setMergeMode] = useState('merge');

  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  const existingReportForDate = (zReports || []).find(
    r => r.date === (extractedZReport?.date || selectedJournalDate)
  );

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setScanError(null);
      setExtractedZReport(null);
      setNewItemConfigs({});
      const base64Data = await fileToBase64(file);
      setImagePreview(base64Data.fullDataUrl);
    } catch (err) {
      setScanError('Failed to read image: ' + err.message);
    }
  };

  const applyReconciliationAndSet = (rawData) => {
    if (!rawData.date || selectedJournalDate) {
      rawData.date = selectedJournalDate || rawData.date;
    }
    const reconciled = reconcileScannedReport(rawData, products, productAliases, isReceiptNoise);
    setExtractedZReport(reconciled);
    setNewItemConfigs({});
    setMergeMode('merge');
  };

  const handleRunScan = async (overrideText = null) => {
    setIsScanning(true);
    setScanError(null);

    try {
      if (!geminiApiKey && !overrideText && !rawText.trim()) {
        throw new Error('Please configure your free Google Gemini API key in Settings to scan receipts.');
      }

      const preferredModel = localStorage.getItem('gemini_preferred_model');
      const modelToUse = (preferredModel === 'auto' || preferredModel === 'gemini-1.5-flash') ? '' : preferredModel;

      let data;
      if (imagePreview && scanMode === 'camera') {
        const commaIdx = imagePreview.indexOf(',');
        const mime = imagePreview.substring(5, commaIdx).split(';')[0];
        const rawB64 = imagePreview.substring(commaIdx + 1);

        data = await extractZReportWithGemini({
          apiKey: geminiApiKey,
          imageBase64: rawB64,
          mimeType: mime,
          preferredModel: modelToUse,
          catalogProducts: products,
          targetDate: selectedJournalDate
        });
      } else if (overrideText || rawText.trim()) {
        const textToProcess = overrideText || rawText.trim();
        if (geminiApiKey) {
          try {
            data = await extractZReportWithGemini({
              apiKey: geminiApiKey,
              rawText: textToProcess,
              preferredModel: modelToUse,
              catalogProducts: products,
              targetDate: selectedJournalDate
            });
          } catch {
            data = parseReceiptWithSmartHeuristic(textToProcess, products, selectedJournalDate);
          }
        } else {
          data = parseReceiptWithSmartHeuristic(textToProcess, products, selectedJournalDate);
        }
      } else {
        throw new Error('Please select a receipt image or paste text to scan.');
      }

      applyReconciliationAndSet(data);
      showToast(data.isFallback ? 'Extracted with built-in parser. Verify items & totals.' : 'Slip extracted and reconciled against catalog.');
    } catch (err) {
      setScanError(err.message || 'Failed to extract Z-Report data.');
    } finally {
      setIsScanning(false);
    }
  };

  const handleSmartFallback = () => {
    const fallbackData = parseReceiptWithSmartHeuristic(rawText || 'Daily Sales Z-Report Total: 0', products, selectedJournalDate);
    applyReconciliationAndSet(fallbackData);
    setScanError(null);
    showToast('Extracted with Smart Heuristic parser.');
  };

  const handleUpdateCatalogPrice = async (productId, newPrice) => {
    const target = products.find(p => p.id === productId);
    if (!target) return;
    await updateProduct(productId, { ...target, price: newPrice });
    showToast(`Updated catalog price of ${target.name} to ${shopProfile.currency}${newPrice}`);
  };

  const handleConfirmAndSave = async () => {
    if (!extractedZReport || !extractedZReport.items || extractedZReport.items.length === 0) {
      showToast('No items to save.', 'error');
      return;
    }

    const aliasesToSave = [];
    const productsToCatalog = [];

    extractedZReport.items.forEach((item, idx) => {
      if (item.saveAliasFrom && item.productId) {
        aliasesToSave.push({ productId: item.productId, aliasName: item.saveAliasFrom });
      }
      const cfg = newItemConfigs[idx];
      if (!item.productId && cfg?.addToCatalog && cfg?.category?.trim()) {
        productsToCatalog.push({
          name: item.productName,
          category: cfg.category.trim(),
          price: parseFloat(item.unitPrice) || 0,
          costPrice: cfg.costPrice ?? Math.round((parseFloat(item.unitPrice) || 0) * 0.7),
          taxRate: item.taxRate ?? 5,
          hsnCode: item.hsnCode || '999999',
          unit: item.unit || 'pcs',
          stock: cfg.stock ?? 50,
          addToCatalog: true,
          action: 'new'
        });
      }
    });

    const targetDate = extractedZReport.date || selectedJournalDate || new Date().toISOString().split('T')[0];
    const hasExisting = (zReports || []).some(r => r.date === targetDate);

    const saved = await addOrUpdateZReport(
      {
        ...extractedZReport,
        date: targetDate,
        mergeMode: hasExisting ? mergeMode : 'replace',
        aliasesToSave
      },
      productsToCatalog
    );

    setSelectedJournalDate(saved?.date || targetDate);
    setActiveTab('daily_journal');
    setExtractedZReport(null);
    setImagePreview(null);
    setNewItemConfigs({});
  };

  if (extractedZReport) {
    return (
      <ScanReviewWorkbench
        report={extractedZReport}
        setReport={setExtractedZReport}
        imagePreview={imagePreview}
        products={products}
        shopProfile={shopProfile}
        existingReportForDate={existingReportForDate}
        mergeMode={mergeMode}
        setMergeMode={setMergeMode}
        newItemConfigs={newItemConfigs}
        setNewItemConfigs={setNewItemConfigs}
        onSave={handleConfirmAndSave}
        onDiscard={() => {
          setExtractedZReport(null);
          setImagePreview(null);
          setNewItemConfigs({});
        }}
        onRescan={() => setExtractedZReport(null)}
        onUpdateCatalogPrice={handleUpdateCatalogPrice}
      />
    );
  }

  return (
    <div className="space-y-5 pb-24">
      {!geminiApiKey && (
        <div className="p-4 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-amber-900 dark:text-amber-200">
            <Key className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Configure your free Google Gemini API key in Settings to scan receipt photos.</span>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="px-4 py-1.5 rounded-xl bg-neutral-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold"
          >
            Open Settings
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT: Capture / Upload / Text Mode */}
        <div className="lg:col-span-8 ledger-card rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="font-display font-bold text-base text-neutral-900 dark:text-zinc-100">
                Scan Sales Slip or Z-Report
              </h2>
              <p className="text-xs text-neutral-500 dark:text-zinc-400 mt-0.5">
                Supports thermal POS Z-reports, handwritten khata slips, and individual bills.
              </p>
            </div>

            <div className="inline-flex p-1 rounded-xl bg-neutral-100 dark:bg-zinc-900 border border-neutral-200/80 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setScanMode('camera')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  scanMode === 'camera'
                    ? 'bg-white dark:bg-zinc-800 text-neutral-900 dark:text-zinc-100 shadow-2xs'
                    : 'text-neutral-500 dark:text-zinc-400'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                Photo / PDF
              </button>
              <button
                type="button"
                onClick={() => setScanMode('text')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  scanMode === 'text'
                    ? 'bg-white dark:bg-zinc-800 text-neutral-900 dark:text-zinc-100 shadow-2xs'
                    : 'text-neutral-500 dark:text-zinc-400'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Paste Text
              </button>
            </div>
          </div>

          <input type="file" accept="image/*" capture="environment" ref={cameraInputRef} onChange={handleFileChange} className="hidden" />
          <input type="file" accept="image/*,.pdf" ref={fileInputRef} onChange={handleFileChange} className="hidden" />

          {scanMode === 'camera' ? (
            imagePreview ? (
              <div className="space-y-4">
                <div className="relative rounded-2xl overflow-hidden border border-neutral-200 dark:border-zinc-800 bg-neutral-950">
                  <img src={imagePreview} alt="Receipt preview" className="w-full max-h-96 object-contain mx-auto" />
                  {isScanning && (
                    <div className="absolute inset-0 bg-black/65 backdrop-blur-2xs flex flex-col items-center justify-center text-white">
                      <Loader2 className="w-8 h-8 animate-spin mb-2" />
                      <span className="font-display font-bold text-sm">Extracting & Reconciling against Catalog...</span>
                      <span className="text-xs text-neutral-300 mt-1">Checking decimal quantities, HSN codes & rates</span>
                    </div>
                  )}
                  {!isScanning && (
                    <button
                      type="button"
                      onClick={() => setImagePreview(null)}
                      className="absolute top-3 right-3 px-3 py-1.5 rounded-xl bg-black/75 text-white text-xs font-semibold flex items-center gap-1 hover:bg-black"
                    >
                      <X className="w-3.5 h-3.5" /> Remove
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleRunScan()}
                  disabled={isScanning}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-rust-700 via-rust-600 to-copper-600 hover:from-rust-600 hover:to-copper-500 text-white font-display font-bold text-sm shadow-spray-rust flex items-center justify-center gap-2"
                >
                  {isScanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {isScanning ? 'Analyzing with Gemini...' : 'Extract & Reconcile with AI'}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex flex-col items-center justify-center p-8 rounded-2xl border-2 border-dashed border-neutral-200 dark:border-zinc-700 hover:border-rust-500/60 bg-neutral-50/70 dark:bg-zinc-900/50 transition-all text-center group"
                >
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-rust-700 to-copper-600 text-white flex items-center justify-center mb-3 shadow-spray-rust group-hover:scale-105 transition-transform">
                    <Camera className="w-6 h-6" />
                  </div>
                  <span className="font-display font-bold text-sm text-neutral-900 dark:text-zinc-100">Camera Capture</span>
                  <span className="text-xs text-neutral-500 dark:text-zinc-400 mt-1">Snap thermal bill or handwritten page</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex flex-col items-center justify-center p-8 rounded-2xl border-2 border-dashed border-neutral-200 dark:border-zinc-700 hover:border-neutral-400 dark:hover:border-zinc-500 bg-neutral-50/70 dark:bg-zinc-900/50 transition-all text-center group"
                >
                  <div className="w-12 h-12 rounded-2xl bg-neutral-200 dark:bg-zinc-800 text-neutral-800 dark:text-zinc-200 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                    <Upload className="w-6 h-6" />
                  </div>
                  <span className="font-display font-bold text-sm text-neutral-900 dark:text-zinc-100">Upload Image / PDF</span>
                  <span className="text-xs text-neutral-500 dark:text-zinc-400 mt-1">Select receipt photo from device</span>
                </button>
              </div>
            )
          ) : (
            <div className="space-y-4">
              <textarea
                rows={8}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Paste daily closing text, e.g.:&#10;1. CAMRIC - 18.5 mtr @ 78 = 1443&#10;2. 2/2RUBIA - 5.75 mtr @ 200 = 1150"
                className="ledger-input font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => handleRunScan(rawText)}
                disabled={isScanning || !rawText.trim()}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-rust-700 via-rust-600 to-copper-600 text-white font-display font-bold text-sm shadow-spray-rust flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isScanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                Extract Daily Data
              </button>
            </div>
          )}

          {scanError && (
            <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 space-y-2.5 text-sm text-red-700 dark:text-red-300">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{scanError}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="px-3 py-1.5 rounded-xl bg-neutral-900 text-white text-xs font-semibold"
                >
                  Configure Key
                </button>
                <button
                  type="button"
                  onClick={handleSmartFallback}
                  className="px-3 py-1.5 rounded-xl bg-red-100 dark:bg-red-900/50 text-red-800 dark:text-red-200 text-xs font-semibold flex items-center gap-1"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Use Smart Parser
                </button>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT: Target Date & Catalog Context */}
        <div className="lg:col-span-4 space-y-4">
          <div className="ledger-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-rust-50 dark:bg-rust-950/60 border border-rust-200 dark:border-rust-800/60 flex items-center justify-center text-rust-600 dark:text-rust-400">
                <Calendar className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-display font-bold text-sm text-neutral-900 dark:text-zinc-100">Target Sales Date</h3>
                <p className="text-xs text-neutral-500 dark:text-zinc-400">Applies if slip date is unclear</p>
              </div>
            </div>

            <input
              type="date"
              value={selectedJournalDate}
              onChange={(e) => setSelectedJournalDate(e.target.value)}
              className="ledger-input font-semibold"
            />

            {existingReportForDate ? (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-amber-600" />
                  Report exists for {selectedJournalDate}
                </div>
                <p className="opacity-85">
                  Current Net: {shopProfile.currency}{existingReportForDate.netSales?.toLocaleString()}. You can merge another bill into this day or replace it during review.
                </p>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Ready to log a new daily entry for {selectedJournalDate}.</span>
              </div>
            )}
          </div>

          <div className="ledger-card rounded-2xl p-5 space-y-2.5 text-xs text-neutral-600 dark:text-zinc-400">
            <h4 className="font-display font-bold text-sm text-neutral-900 dark:text-zinc-100">
              How Verification Works
            </h4>
            <p>• Catalog prices ({products.length} items) & saved aliases ({productAliases.length}) are matched automatically.</p>
            <p>• Fractional meters/weights (<span className="font-mono">0.3, 1.8, 18.5 mtr</span>) are preserved and auto-derived if truncated.</p>
            <p>• Any rate or math mismatch is flagged inline before saving.</p>
          </div>
        </div>
      </div>
    </div>
  );
};
