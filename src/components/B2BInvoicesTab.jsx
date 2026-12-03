import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import {
  FileText,
  Plus,
  Search,
  Building2,
  Users,
  Trash2,
  Eye,
  Edit3,
  Copy,
  CheckCircle2,
  Clock,
  Ban,
  IndianRupee,
  X,
  Package,
  AlertCircle,
  CreditCard,
  Download,
  Sparkles,
  ArrowRight,
  Landmark,
  QrCode
} from 'lucide-react';
import {
  INDIAN_STATE_OPTIONS,
  validateGSTIN,
  getStateFromGstinOrCode,
  detectSupplyType,
  getNextInvoiceNumber,
  calculateInvoiceTotals,
  numberToIndianWords
} from '../utils/b2bInvoiceUtils';
import { downloadInvoicePdf } from '../utils/invoicePdf';
import { B2BInvoicePrintPreview } from './B2BInvoicePrintPreview';
import { ModalPortal } from './ModalPortal';

const UNIT_OPTIONS = ['pcs', 'mtr', 'kg', 'gm', 'pkt', 'box', 'pair', 'set', 'roll', 'jar', 'bag', 'bottle'];
const TAX_RATES = [0, 5, 12, 18, 28];
const PAYMENT_MODES = ['Credit', 'UPI', 'Bank Transfer', 'Cash', 'Cheque'];

const STATUS_BADGES = {
  Draft: 'bg-neutral-100 text-neutral-700 border-neutral-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700',
  Issued: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60',
  'Partially Paid': 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/60',
  Paid: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60',
  Cancelled: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800/60'
};

export const B2BInvoicesTab = ({ onOpenSettings }) => {
  const {
    products,
    b2bCustomers,
    b2bInvoices,
    shopProfile,
    addB2BCustomer,
    updateB2BCustomer,
    deleteB2BCustomer,
    saveB2BInvoice,
    recordB2BInvoicePayment,
    cancelB2BInvoice,
    deleteB2BInvoice,
    showToast
  } = useApp();

  const currency = shopProfile.currency || '₹';
  const [subView, setSubView] = useState('invoices'); // 'invoices' | 'buyers'
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [monthFilter, setMonthFilter] = useState('All');

  // Preview, Builder, Payment, & Customer Modals
  const [previewInvoice, setPreviewInvoice] = useState(null);
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [paymentModalInvoice, setPaymentModalInvoice] = useState(null);
  const [paymentInput, setPaymentInput] = useState({ paidAmount: '', paymentMode: 'UPI' });
  const [buyerModal, setBuyerModal] = useState(null); // null | { mode: 'add'|'edit', data }

  // Builder Form State
  const [builderForm, setBuilderForm] = useState(null);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [saveBuyerChecked, setSaveBuyerChecked] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const availableMonths = useMemo(() => {
    const set = new Set((b2bInvoices || []).map(i => (i.invoiceDate || '').substring(0, 7)).filter(Boolean));
    return Array.from(set).sort().reverse();
  }, [b2bInvoices]);

  // KPI Metrics (exclude Draft and Cancelled from billed revenue)
  const kpis = useMemo(() => {
    const active = (b2bInvoices || []).filter(i => i.status !== 'Draft' && i.status !== 'Cancelled');
    const totalBilled = active.reduce((acc, i) => acc + (parseFloat(i.grandTotal) || 0), 0);
    const totalCollected = active.reduce((acc, i) => acc + (parseFloat(i.paidAmount) || 0), 0);
    const totalPending = Math.max(0, totalBilled - totalCollected);
    const totalTax = active.reduce((acc, i) => acc + (parseFloat(i.taxTotal) || 0), 0);
    return {
      activeCount: active.length,
      totalBilled,
      totalCollected,
      totalPending,
      totalTax
    };
  }, [b2bInvoices]);

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (b2bInvoices || []).filter(inv => {
      if (statusFilter !== 'All' && inv.status !== statusFilter) return false;
      if (monthFilter !== 'All' && !(inv.invoiceDate || '').startsWith(monthFilter)) return false;
      if (q) {
        const hay = `${inv.invoiceNumber} ${inv.buyerName} ${inv.buyerGstin || ''} ${inv.poNumber || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [b2bInvoices, searchQuery, statusFilter, monthFilter]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return b2bCustomers || [];
    return (b2bCustomers || []).filter(c =>
      `${c.businessName} ${c.gstin || ''} ${c.phone || ''}`.toLowerCase().includes(q)
    );
  }, [b2bCustomers, searchQuery]);

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    const list = products || [];
    if (!q) return list.slice(0, 8);
    return list.filter(p =>
      p.name.toLowerCase().includes(q) || (p.hsnCode && p.hsnCode.toLowerCase().includes(q))
    ).slice(0, 12);
  }, [products, catalogSearch]);

  // Open Builder for New, Edit, or Duplicate Invoice
  const openBuilder = (options = {}) => {
    const { invoice = null, duplicate = false, prefillBuyer = null } = options;
    const today = new Date().toISOString().split('T')[0];
    const defaultPos = getStateFromGstinOrCode(shopProfile.gstin, '29-Karnataka');

    if (invoice) {
      const invDate = duplicate ? today : invoice.invoiceDate;
      const invNumber = duplicate
        ? getNextInvoiceNumber(b2bInvoices, shopProfile.invoicePrefix || 'INV', today)
        : invoice.invoiceNumber;

      setBuilderForm({
        id: duplicate ? null : invoice.id,
        customerId: invoice.customerId || '',
        invoiceNumber: invNumber,
        invoiceDate: invDate,
        dueDate: duplicate ? '' : (invoice.dueDate || ''),
        poNumber: invoice.poNumber || '',
        buyerName: invoice.buyerName || '',
        buyerGstin: invoice.buyerGstin || '',
        buyerPhone: invoice.buyerPhone || '',
        buyerEmail: invoice.buyerEmail || '',
        buyerAddress: invoice.buyerAddress || '',
        placeOfSupply: invoice.placeOfSupply || defaultPos,
        supplyType: invoice.supplyType || 'INTRA',
        pricingMode: invoice.pricingMode || 'EXCLUSIVE',
        shippingCharge: invoice.shippingCharge || 0,
        autoRoundOff: true,
        paidAmount: duplicate ? 0 : (invoice.paidAmount || 0),
        paymentMode: invoice.paymentMode || 'Credit',
        deductStock: invoice.deductStock !== undefined ? invoice.deductStock : true,
        notes: invoice.notes || '',
        terms: invoice.terms || shopProfile.invoiceTerms || '',
        items: (invoice.items || []).map((it, idx) => ({
          tempId: `row-${Date.now()}-${idx}`,
          productId: it.productId || null,
          productName: it.productName || '',
          hsnCode: it.hsnCode || '',
          quantity: it.quantity ?? 1,
          unit: it.unit || 'pcs',
          unitPrice: it.unitPrice ?? 0,
          discountPercent: it.discountPercent ?? 0,
          taxRate: it.taxRate ?? 5
        }))
      });
      setSaveBuyerChecked(false);
    } else {
      const buyerPos = prefillBuyer
        ? getStateFromGstinOrCode(prefillBuyer.gstin || prefillBuyer.stateCode, defaultPos)
        : defaultPos;
      const supplyType = detectSupplyType(shopProfile.gstin, prefillBuyer?.gstin || '', buyerPos);

      setBuilderForm({
        id: null,
        customerId: prefillBuyer?.id || '',
        invoiceNumber: getNextInvoiceNumber(b2bInvoices, shopProfile.invoicePrefix || 'INV', today),
        invoiceDate: today,
        dueDate: '',
        poNumber: '',
        buyerName: prefillBuyer?.businessName || '',
        buyerGstin: prefillBuyer?.gstin || '',
        buyerPhone: prefillBuyer?.phone || '',
        buyerEmail: prefillBuyer?.email || '',
        buyerAddress: prefillBuyer?.billingAddress || '',
        placeOfSupply: buyerPos,
        supplyType,
        pricingMode: 'EXCLUSIVE',
        shippingCharge: 0,
        autoRoundOff: true,
        paidAmount: 0,
        paymentMode: 'Credit',
        deductStock: true,
        notes: '',
        terms: shopProfile.invoiceTerms || '',
        items: []
      });
      setSaveBuyerChecked(false);
    }
    setCatalogSearch('');
    setIsBuilderOpen(true);
  };

  const handleSelectSavedBuyer = (customerId) => {
    if (!customerId) {
      setBuilderForm(prev => ({ ...prev, customerId: '' }));
      return;
    }
    const cust = (b2bCustomers || []).find(c => c.id === customerId);
    if (!cust) return;
    const defaultPos = getStateFromGstinOrCode(shopProfile.gstin, '29-Karnataka');
    const pos = getStateFromGstinOrCode(cust.gstin || cust.stateCode, defaultPos);
    const supplyType = detectSupplyType(shopProfile.gstin, cust.gstin, pos);

    setBuilderForm(prev => ({
      ...prev,
      customerId: cust.id,
      buyerName: cust.businessName,
      buyerGstin: cust.gstin || '',
      buyerPhone: cust.phone || '',
      buyerEmail: cust.email || '',
      buyerAddress: cust.billingAddress || '',
      placeOfSupply: pos,
      supplyType
    }));
    setSaveBuyerChecked(false);
  };

  const handleBuyerGstinChange = (rawVal) => {
    const val = rawVal.toUpperCase();
    const check = validateGSTIN(val);
    setBuilderForm(prev => {
      const nextPos = check.stateLabel ? check.stateLabel : prev.placeOfSupply;
      const nextSupply = detectSupplyType(shopProfile.gstin, val, nextPos);
      return {
        ...prev,
        buyerGstin: val,
        placeOfSupply: nextPos,
        supplyType: nextSupply
      };
    });
  };

  const handlePlaceOfSupplyChange = (nextPos) => {
    setBuilderForm(prev => ({
      ...prev,
      placeOfSupply: nextPos,
      supplyType: detectSupplyType(shopProfile.gstin, prev.buyerGstin, nextPos)
    }));
  };

  const handleAddCatalogProduct = (prod) => {
    setBuilderForm(prev => {
      const existingIdx = prev.items.findIndex(i => i.productId === prod.id);
      if (existingIdx >= 0) {
        const nextItems = prev.items.map((it, idx) =>
          idx === existingIdx ? { ...it, quantity: (parseFloat(it.quantity) || 0) + 1 } : it
        );
        return { ...prev, items: nextItems };
      }
      return {
        ...prev,
        items: [
          ...prev.items,
          {
            tempId: `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            productId: prod.id,
            productName: prod.name,
            hsnCode: prod.hsnCode || '999999',
            quantity: 1,
            unit: prod.unit || 'pcs',
            unitPrice: prod.price || 0,
            discountPercent: 0,
            taxRate: prod.taxRate ?? 5
          }
        ]
      };
    });
  };

  const handleAddCustomRow = () => {
    setBuilderForm(prev => ({
      ...prev,
      items: [
        ...prev.items,
        {
          tempId: `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          productId: null,
          productName: '',
          hsnCode: '',
          quantity: 1,
          unit: 'pcs',
          unitPrice: 0,
          discountPercent: 0,
          taxRate: 5
        }
      ]
    }));
  };

  const handleUpdateRow = (tempId, field, value) => {
    setBuilderForm(prev => ({
      ...prev,
      items: prev.items.map(it => (it.tempId === tempId ? { ...it, [field]: value } : it))
    }));
  };

  const handleRemoveRow = (tempId) => {
    setBuilderForm(prev => ({
      ...prev,
      items: prev.items.filter(it => it.tempId !== tempId)
    }));
  };

  // Live computed totals for the builder
  const computedSummary = useMemo(() => {
    if (!builderForm) return null;
    return calculateInvoiceTotals(builderForm.items, {
      supplyType: builderForm.supplyType,
      pricingMode: builderForm.pricingMode,
      shippingCharge: builderForm.shippingCharge,
      autoRoundOff: builderForm.autoRoundOff
    });
  }, [builderForm]);

  const buyerGstinValidation = useMemo(() => {
    return validateGSTIN(builderForm?.buyerGstin || '');
  }, [builderForm?.buyerGstin]);

  const handleSaveBuilder = async (targetStatus = 'Issued', openPreviewAfter = false) => {
    if (!builderForm || !computedSummary) return;

    if (!builderForm.invoiceNumber.trim()) {
      showToast('Invoice number is required', 'error');
      return;
    }
    if (!builderForm.buyerName.trim()) {
      showToast('Buyer business name is required', 'error');
      return;
    }
    if (builderForm.buyerGstin && !buyerGstinValidation.valid) {
      showToast(buyerGstinValidation.message, 'error');
      return;
    }
    if (builderForm.items.length === 0) {
      showToast('Add at least one line item to the invoice', 'error');
      return;
    }
    const invalidItem = builderForm.items.find(it => !it.productName.trim());
    if (invalidItem) {
      showToast('Every line item needs a product/service description', 'error');
      return;
    }

    setIsSaving(true);
    try {
      let customerId = builderForm.customerId || null;

      // Optionally save new buyer into B2B Parties directory
      if (saveBuyerChecked && !customerId) {
        const createdBuyer = await addB2BCustomer({
          businessName: builderForm.buyerName.trim(),
          gstin: builderForm.buyerGstin.trim().toUpperCase(),
          stateCode: builderForm.placeOfSupply,
          phone: builderForm.buyerPhone.trim(),
          email: builderForm.buyerEmail.trim(),
          billingAddress: builderForm.buyerAddress.trim()
        });
        customerId = createdBuyer?.id || null;
      }

      const paidNum = Math.min(computedSummary.grandTotal, Math.max(0, parseFloat(builderForm.paidAmount) || 0));
      let finalStatus = targetStatus;
      if (targetStatus !== 'Draft') {
        if (paidNum >= computedSummary.grandTotal - 0.01 && computedSummary.grandTotal > 0) {
          finalStatus = 'Paid';
        } else if (paidNum > 0) {
          finalStatus = 'Partially Paid';
        } else {
          finalStatus = 'Issued';
        }
      }

      const payload = {
        id: builderForm.id || undefined,
        customerId,
        invoiceNumber: builderForm.invoiceNumber.trim(),
        invoiceDate: builderForm.invoiceDate,
        dueDate: builderForm.dueDate || null,
        poNumber: builderForm.poNumber.trim(),
        buyerName: builderForm.buyerName.trim(),
        buyerGstin: builderForm.buyerGstin.trim().toUpperCase(),
        buyerPhone: builderForm.buyerPhone.trim(),
        buyerEmail: builderForm.buyerEmail.trim(),
        buyerAddress: builderForm.buyerAddress.trim(),
        placeOfSupply: builderForm.placeOfSupply,
        supplyType: builderForm.supplyType,
        pricingMode: builderForm.pricingMode,
        subtotalTaxable: computedSummary.subtotalTaxable,
        discountTotal: computedSummary.discountTotal,
        shippingCharge: computedSummary.shippingCharge,
        cgstTotal: computedSummary.cgstTotal,
        sgstTotal: computedSummary.sgstTotal,
        igstTotal: computedSummary.igstTotal,
        taxTotal: computedSummary.taxTotal,
        roundOff: computedSummary.roundOff,
        grandTotal: computedSummary.grandTotal,
        paidAmount: paidNum,
        paymentMode: builderForm.paymentMode,
        status: finalStatus,
        deductStock: builderForm.deductStock,
        notes: builderForm.notes.trim(),
        terms: builderForm.terms.trim(),
        items: computedSummary.items
      };

      const saved = await saveB2BInvoice(payload);
      setIsBuilderOpen(false);
      setBuilderForm(null);
      if (openPreviewAfter && saved) {
        setPreviewInvoice(saved);
      }
    } catch (err) {
      console.error('Invoice save failed:', err);
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenPaymentModal = (inv) => {
    setPaymentModalInvoice(inv);
    setPaymentInput({
      paidAmount: String(inv.grandTotal || 0),
      paymentMode: inv.paymentMode === 'Credit' ? 'UPI' : (inv.paymentMode || 'UPI')
    });
  };

  const handleSubmitPayment = async (e) => {
    e.preventDefault();
    if (!paymentModalInvoice) return;
    await recordB2BInvoicePayment(paymentModalInvoice.id, {
      paidAmount: parseFloat(paymentInput.paidAmount) || 0,
      paymentMode: paymentInput.paymentMode
    });
    setPaymentModalInvoice(null);
  };

  const handleCancelInvoice = async (inv) => {
    const msg = inv.stockDeducted
      ? `Cancel invoice ${inv.invoiceNumber}? This removes it from GSTR-1 and restores deducted product stock.`
      : `Cancel invoice ${inv.invoiceNumber}? This removes it from GSTR-1.`;
    if (!window.confirm(msg)) return;
    await cancelB2BInvoice(inv.id);
  };

  const handleDeleteInvoice = async (inv) => {
    if (!window.confirm(`Permanently delete invoice ${inv.invoiceNumber}?`)) return;
    await deleteB2BInvoice(inv.id);
  };

  const openBuyerModal = (mode, existing = null) => {
    const defaultPos = getStateFromGstinOrCode(shopProfile.gstin, '29-Karnataka');
    setBuyerModal({
      mode,
      data: existing
        ? { ...existing }
        : {
            businessName: '',
            gstin: '',
            stateCode: defaultPos,
            phone: '',
            email: '',
            billingAddress: '',
            shippingAddress: '',
            notes: ''
          }
    });
  };

  const handleSaveBuyerModal = async (e) => {
    e.preventDefault();
    if (!buyerModal?.data?.businessName?.trim()) {
      showToast('Business name is required', 'error');
      return;
    }
    const gstCheck = validateGSTIN(buyerModal.data.gstin);
    if (buyerModal.data.gstin && !gstCheck.valid) {
      showToast(gstCheck.message, 'error');
      return;
    }

    if (buyerModal.mode === 'edit') {
      await updateB2BCustomer(buyerModal.data.id, buyerModal.data);
    } else {
      await addB2BCustomer(buyerModal.data);
    }
    setBuyerModal(null);
  };

  return (
    <div className="space-y-4 pb-24 animate-fade-in">
      {/* Top Header & Primary CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-lg text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
            <FileText className="w-5 h-5 text-rust-600 dark:text-rust-400" />
            B2B GST Tax Invoices
          </h2>
          <p className="text-[11px] text-neutral-500 dark:text-zinc-400 mt-0.5">
            Create GST-compliant Tax Invoices, manage B2B buyers, and sync directly with GSTR-1 Table 4 &amp; Table 12
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-neutral-200 dark:border-zinc-800 hover:border-neutral-400 text-neutral-800 dark:text-zinc-200 font-display font-semibold text-xs flex items-center gap-1.5 shadow-2xs"
              title="Configure Bank Account, IFSC, Branch & UPI QR"
            >
              <Landmark className="w-3.5 h-3.5 text-rust-600 dark:text-rust-400" />
              Bank &amp; UPI QR
            </button>
          )}
          <button
            type="button"
            onClick={() => openBuyerModal('add')}
            className="px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-neutral-200 dark:border-zinc-800 hover:border-neutral-400 text-neutral-800 dark:text-zinc-200 font-display font-semibold text-xs flex items-center gap-1.5 shadow-2xs"
          >
            <Users className="w-3.5 h-3.5" />
            Add Buyer
          </button>
          <button
            type="button"
            onClick={() => openBuilder()}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-rust-700 via-rust-600 to-copper-600 hover:opacity-95 text-white font-display font-bold text-xs flex items-center gap-1.5 shadow-spray-rust"
          >
            <Plus className="w-4 h-4" />
            New Tax Invoice
          </button>
        </div>
      </div>

      {/* Prompt to configure Bank Account & UPI QR if missing */}
      {!shopProfile.bankAccountNo && !shopProfile.upiId && onOpenSettings && (
        <div className="bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2.5 text-amber-900 dark:text-amber-200">
            <QrCode className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              Add your <strong>Bank Account, IFSC, Branch &amp; UPI ID</strong> so buyers see payment details and a scannable <strong>UPI QR Code</strong> on every B2B Tax Invoice.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-display font-bold text-[11px] shrink-0 self-start sm:self-auto"
          >
            Configure Bank &amp; UPI
          </button>
        </div>
      )}

      {/* Sub-view Switcher */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex p-1 rounded-2xl bg-neutral-100 dark:bg-zinc-900 border border-neutral-200/80 dark:border-zinc-800 text-xs">
          <button
            type="button"
            onClick={() => setSubView('invoices')}
            className={`px-3.5 py-1.5 rounded-xl font-display font-semibold flex items-center gap-1.5 transition-all ${
              subView === 'invoices'
                ? 'bg-white dark:bg-zinc-800 text-neutral-900 dark:text-white shadow-2xs'
                : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-zinc-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Invoices ({(b2bInvoices || []).length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('buyers')}
            className={`px-3.5 py-1.5 rounded-xl font-display font-semibold flex items-center gap-1.5 transition-all ${
              subView === 'buyers'
                ? 'bg-white dark:bg-zinc-800 text-neutral-900 dark:text-white shadow-2xs'
                : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-zinc-200'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            B2B Buyers ({(b2bCustomers || []).length})
          </button>
        </div>

        {/* Search Input */}
        <div className="relative flex-1 min-w-[210px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={subView === 'invoices' ? 'Search invoice #, buyer, GSTIN...' : 'Search buyer name, GSTIN, phone...'}
            className="w-full pl-8 pr-3 py-2 text-xs rounded-xl bg-white dark:bg-zinc-900 border border-neutral-200/80 dark:border-zinc-800 text-neutral-900 dark:text-zinc-100 outline-none focus:border-rust-500"
          />
        </div>
      </div>

      {/* INVOICES VIEW */}
      {subView === 'invoices' && (
        <>
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="bg-white dark:bg-zinc-900 rounded-2xl p-3.5 border border-neutral-200/80 dark:border-zinc-800/80 shadow-2xs">
              <span className="text-[11px] font-medium text-neutral-500 dark:text-zinc-400 block">
                Total B2B Billed
              </span>
              <p className="font-display font-bold text-base sm:text-lg text-neutral-900 dark:text-neutral-100 mt-0.5 tabular-nums">
                {currency}{kpis.totalBilled.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </p>
              <span className="text-[10px] text-neutral-500 dark:text-zinc-400">
                {kpis.activeCount} issued invoice{kpis.activeCount === 1 ? '' : 's'}
              </span>
            </div>

            <div className="bg-white dark:bg-zinc-900 rounded-2xl p-3.5 border border-neutral-200/80 dark:border-zinc-800/80 shadow-2xs">
              <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 block">
                Collected
              </span>
              <p className="font-display font-bold text-base sm:text-lg text-emerald-700 dark:text-emerald-300 mt-0.5 tabular-nums">
                {currency}{kpis.totalCollected.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </p>
              <span className="text-[10px] text-neutral-500 dark:text-zinc-400">Received payments</span>
            </div>

            <div className="bg-white dark:bg-zinc-900 rounded-2xl p-3.5 border border-neutral-200/80 dark:border-zinc-800/80 shadow-2xs">
              <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400 block">
                Pending Receivables
              </span>
              <p className="font-display font-bold text-base sm:text-lg text-amber-700 dark:text-amber-300 mt-0.5 tabular-nums">
                {currency}{kpis.totalPending.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </p>
              <span className="text-[10px] text-neutral-500 dark:text-zinc-400">Balance due</span>
            </div>

            <div className="bg-white dark:bg-zinc-900 rounded-2xl p-3.5 border border-rust-200/80 dark:border-rust-800/60 shadow-2xs">
              <span className="text-[11px] font-medium text-rust-700 dark:text-rust-300 block">
                B2B Output GST
              </span>
              <p className="font-display font-bold text-base sm:text-lg text-rust-700 dark:text-rust-300 mt-0.5 tabular-nums">
                {currency}{kpis.totalTax.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </p>
              <span className="text-[10px] text-neutral-500 dark:text-zinc-400">Synced to GSTR-1 Table 4</span>
            </div>
          </div>

          {/* Filter Strip */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              {['All', 'Issued', 'Partially Paid', 'Paid', 'Draft', 'Cancelled'].map(st => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-display font-semibold border whitespace-nowrap transition-all ${
                    statusFilter === st
                      ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-zinc-100 dark:text-neutral-900 dark:border-zinc-100'
                      : 'bg-white dark:bg-zinc-900 text-neutral-600 dark:text-zinc-400 border-neutral-200 dark:border-zinc-800 hover:border-neutral-400'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            {availableMonths.length > 0 && (
              <select
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="text-xs font-display font-semibold bg-white dark:bg-zinc-900 border border-neutral-200 dark:border-zinc-800 rounded-xl px-2.5 py-1.5 text-neutral-800 dark:text-zinc-200 outline-none"
              >
                <option value="All">All Months</option>
                {availableMonths.map(m => (
                  <option key={m} value={m}>
                    {new Date(`${m}-01`).toLocaleString('en-US', { month: 'short', year: 'numeric' })}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Invoices List */}
          {filteredInvoices.length === 0 ? (
            <div className="bg-white dark:bg-zinc-900 rounded-3xl p-8 border border-neutral-200/80 dark:border-zinc-800/80 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-rust-50 dark:bg-rust-950/60 border border-rust-200 dark:border-rust-800/60 text-rust-600 dark:text-rust-400 flex items-center justify-center mx-auto">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display font-bold text-sm text-neutral-900 dark:text-neutral-100">
                  No B2B Invoices Found
                </h3>
                <p className="text-xs text-neutral-500 dark:text-zinc-400 mt-1 max-w-sm mx-auto">
                  Generate your first GST-compliant B2B Tax Invoice from your product catalog with auto CGST/SGST or IGST calculation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openBuilder()}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-rust-700 to-copper-600 text-white font-display font-bold text-xs inline-flex items-center gap-1.5 shadow-spray-rust"
              >
                <Plus className="w-3.5 h-3.5" /> Create B2B Invoice
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredInvoices.map(inv => {
                const balance = Math.max(0, (inv.grandTotal || 0) - (inv.paidAmount || 0));
                return (
                  <div
                    key={inv.id}
                    className="bg-white dark:bg-zinc-900 rounded-2xl p-4 border border-neutral-200/80 dark:border-zinc-800/80 shadow-2xs hover:border-neutral-300 dark:hover:border-zinc-700 transition-all"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-xs text-neutral-900 dark:text-neutral-100">
                            {inv.invoiceNumber}
                          </span>
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${STATUS_BADGES[inv.status] || STATUS_BADGES.Draft}`}>
                            {inv.status}
                          </span>
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-zinc-800 text-neutral-600 dark:text-zinc-400">
                            {inv.supplyType === 'INTER' ? 'IGST (Inter-State)' : 'CGST+SGST'}
                          </span>
                        </div>
                        <p className="font-display font-bold text-sm text-neutral-900 dark:text-neutral-100 truncate">
                          {inv.buyerName}
                        </p>
                        <p className="text-[11px] text-neutral-500 dark:text-zinc-400">
                          {inv.invoiceDate} • GSTIN:{' '}
                          <span className="font-mono text-neutral-700 dark:text-zinc-300">
                            {inv.buyerGstin || 'Unregistered'}
                          </span>{' '}
                          • {(inv.items || []).length} item{(inv.items || []).length === 1 ? '' : 's'}
                        </p>
                      </div>

                      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0">
                        <div className="text-left sm:text-right tabular-nums">
                          <p className="font-display font-extrabold text-sm sm:text-base text-neutral-900 dark:text-neutral-100">
                            {currency}{(inv.grandTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </p>
                          {inv.status !== 'Cancelled' && inv.status !== 'Draft' && balance > 0.01 && (
                            <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                              Due: {currency}{balance.toFixed(2)}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1 flex-wrap">
                          <button
                            type="button"
                            onClick={() => setPreviewInvoice(inv)}
                            title="Preview / Print"
                            className="p-1.5 rounded-lg bg-neutral-100 hover:bg-neutral-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-neutral-700 dark:text-zinc-200"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadInvoicePdf(inv, shopProfile)}
                            title="Download PDF"
                            className="p-1.5 rounded-lg bg-rust-50 hover:bg-rust-100 dark:bg-rust-950/50 dark:hover:bg-rust-900/60 text-rust-700 dark:text-rust-300"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          {inv.status !== 'Cancelled' && inv.status !== 'Paid' && (
                            <button
                              type="button"
                              onClick={() => handleOpenPaymentModal(inv)}
                              title="Record Payment"
                              className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {inv.status !== 'Cancelled' && (
                            <button
                              type="button"
                              onClick={() => openBuilder({ invoice: inv })}
                              title="Edit Invoice"
                              className="p-1.5 rounded-lg bg-neutral-100 hover:bg-neutral-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-neutral-700 dark:text-zinc-200"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openBuilder({ invoice: inv, duplicate: true })}
                            title="Duplicate Invoice"
                            className="p-1.5 rounded-lg bg-neutral-100 hover:bg-neutral-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-neutral-700 dark:text-zinc-200"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          {inv.status !== 'Cancelled' && inv.status !== 'Draft' && (
                            <button
                              type="button"
                              onClick={() => handleCancelInvoice(inv)}
                              title="Cancel Invoice"
                              className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {(inv.status === 'Draft' || inv.status === 'Cancelled') && (
                            <button
                              type="button"
                              onClick={() => handleDeleteInvoice(inv)}
                              title="Delete Invoice"
                              className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 dark:bg-red-950/40 text-red-600 dark:text-red-400"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* B2B BUYERS DIRECTORY VIEW */}
      {subView === 'buyers' && (
        <div className="space-y-3">
          {filteredCustomers.length === 0 ? (
            <div className="bg-white dark:bg-zinc-900 rounded-3xl p-8 border border-neutral-200/80 dark:border-zinc-800/80 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-neutral-100 dark:bg-zinc-800 text-neutral-700 dark:text-zinc-300 flex items-center justify-center mx-auto">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display font-bold text-sm text-neutral-900 dark:text-neutral-100">
                  No Saved B2B Buyers Yet
                </h3>
                <p className="text-xs text-neutral-500 dark:text-zinc-400 mt-1 max-w-sm mx-auto">
                  Save repeat business buyers with their GSTIN and billing address for 1-click Tax Invoice creation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openBuyerModal('add')}
                className="px-4 py-2 rounded-xl bg-neutral-900 dark:bg-zinc-100 text-white dark:text-neutral-900 font-display font-bold text-xs inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> Add B2B Buyer
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredCustomers.map(cust => (
                <div
                  key={cust.id}
                  className="bg-white dark:bg-zinc-900 rounded-2xl p-4 border border-neutral-200/80 dark:border-zinc-800/80 shadow-2xs flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-display font-bold text-sm text-neutral-900 dark:text-neutral-100">
                        {cust.businessName}
                      </h4>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-lg bg-neutral-100 dark:bg-zinc-800 text-neutral-700 dark:text-zinc-300 shrink-0">
                        {cust.gstin || 'No GSTIN'}
                      </span>
                    </div>
                    {cust.stateCode && (
                      <p className="text-[11px] text-neutral-500 dark:text-zinc-400">State: {cust.stateCode}</p>
                    )}
                    {cust.billingAddress && (
                      <p className="text-xs text-neutral-600 dark:text-zinc-400 line-clamp-2">{cust.billingAddress}</p>
                    )}
                    {(cust.phone || cust.email) && (
                      <p className="text-[11px] text-neutral-500 dark:text-zinc-400">
                        {[cust.phone, cust.email].filter(Boolean).join(' • ')}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-neutral-100 dark:border-zinc-800">
                    <button
                      type="button"
                      onClick={() => openBuilder({ prefillBuyer: cust })}
                      className="text-xs font-display font-bold text-rust-600 dark:text-rust-400 hover:underline flex items-center gap-1"
                    >
                      Create Invoice <ArrowRight className="w-3 h-3" />
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openBuyerModal('edit', cust)}
                        className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-zinc-800 text-neutral-600 dark:text-zinc-300"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Delete buyer "${cust.businessName}"?`)) {
                            deleteB2BCustomer(cust.id);
                          }
                        }}
                        className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* INVOICE BUILDER MODAL */}
      <ModalPortal
        isOpen={Boolean(isBuilderOpen && builderForm && computedSummary)}
        onClose={() => setIsBuilderOpen(false)}
        align="top"
        backdropClassName="bg-black/70 backdrop-blur-md"
        containerClassName="p-2 sm:p-5"
      >
        {isBuilderOpen && builderForm && computedSummary && (
          <div className="bg-white dark:bg-zinc-900 border border-neutral-200 dark:border-zinc-800 rounded-3xl w-full max-w-5xl shadow-2xl overflow-hidden my-2 animate-scale-up">
            {/* Builder Top Bar */}
            <div className="px-5 py-3.5 border-b border-neutral-200 dark:border-zinc-800 flex items-center justify-between bg-neutral-50 dark:bg-zinc-950/60">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-rust-700 to-copper-600 text-white flex items-center justify-center">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display font-bold text-sm text-neutral-900 dark:text-neutral-100">
                    {builderForm.id ? `Edit Tax Invoice (${builderForm.invoiceNumber})` : 'New B2B GST Tax Invoice'}
                  </h3>
                  <p className="text-[10px] text-neutral-500 dark:text-zinc-400">
                    Seller GSTIN: {shopProfile.gstin || 'Not Set'} • Auto {builderForm.supplyType === 'INTER' ? 'IGST (Inter-State)' : 'CGST + SGST (Intra-State)'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsBuilderOpen(false)}
                className="p-1.5 rounded-xl text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200/60 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-5 max-h-[80vh] overflow-y-auto text-xs">
              {/* Row 1: Invoice Meta + Pricing Mode */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div>
                  <label className="text-[10px] font-semibold text-neutral-500 dark:text-zinc-400 block mb-1">
                    Invoice Number *
                  </label>
                  <input
                    type="text"
                    value={builderForm.invoiceNumber}
                    onChange={(e) => setBuilderForm({ ...builderForm, invoiceNumber: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-xl bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 font-mono font-bold text-neutral-900 dark:text-zinc-100 outline-none focus:border-rust-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-neutral-500 dark:text-zinc-400 block mb-1">
                    Invoice Date *
                  </label>
                  <input
                    type="date"
                    value={builderForm.invoiceDate}
                    onChange={(e) => setBuilderForm({ ...builderForm, invoiceDate: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-xl bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 text-neutral-900 dark:text-zinc-100 outline-none focus:border-rust-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-neutral-500 dark:text-zinc-400 block mb-1">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={builderForm.dueDate}
                    onChange={(e) => setBuilderForm({ ...builderForm, dueDate: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-xl bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 text-neutral-900 dark:text-zinc-100 outline-none focus:border-rust-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-neutral-500 dark:text-zinc-400 block mb-1">
                    PO / Reference
                  </label>
                  <input
                    type="text"
                    placeholder="Optional PO #"
                    value={builderForm.poNumber}
                    onChange={(e) => setBuilderForm({ ...builderForm, poNumber: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-xl bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 text-neutral-900 dark:text-zinc-100 outline-none focus:border-rust-500"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-neutral-500 dark:text-zinc-400 block mb-1">
                    Pricing Mode
                  </label>
                  <select
                    value={builderForm.pricingMode}
                    onChange={(e) => setBuilderForm({ ...builderForm, pricingMode: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-xl bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 font-semibold text-neutral-900 dark:text-zinc-100 outline-none focus:border-rust-500"
                  >
                    <option value="EXCLUSIVE">Tax Exclusive (+GST)</option>
                    <option value="INCLUSIVE">Tax Inclusive (MRP)</option>
                  </select>
                </div>
              </div>

              {/* Row 2: Buyer Details */}
              <div className="bg-neutral-50 dark:bg-zinc-850/60 border border-neutral-200/80 dark:border-zinc-800 rounded-2xl p-3.5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="font-display font-bold text-xs text-neutral-900 dark:text-zinc-100 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-rust-600 dark:text-rust-400" />
                    Buyer / Recipient Details
                  </span>

                  <div className="flex items-center gap-2 flex-wrap">
                    <select
                      value={builderForm.customerId}
                      onChange={(e) => handleSelectSavedBuyer(e.target.value)}
                      className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 text-xs font-semibold text-neutral-800 dark:text-zinc-200 outline-none"
                    >
                      <option value="">-- Select Saved Buyer --</option>
                      {(b2bCustomers || []).map(c => (
                        <option key={c.id} value={c.id}>
                          {c.businessName} {c.gstin ? `(${c.gstin})` : ''}
                        </option>
                      ))}
                    </select>

                    {!builderForm.customerId && builderForm.buyerName.trim() && (
                      <label className="flex items-center gap-1.5 text-[11px] font-medium text-neutral-700 dark:text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={saveBuyerChecked}
                          onChange={(e) => setSaveBuyerChecked(e.target.checked)}
                          className="rounded accent-rust-600"
                        />
                        Save to Buyers
                      </label>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="text-[10px] font-semibold text-neutral-500 dark:text-zinc-400 block mb-1">
                      Buyer Business Name *
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Sri Lakshmi Textiles Pvt Ltd"
                      value={builderForm.buyerName}
                      onChange={(e) => setBuilderForm({ ...builderForm, buyerName: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 text-neutral-900 dark:text-zinc-100 font-semibold outline-none focus:border-rust-500"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-semibold text-neutral-500 dark:text-zinc-400 flex items-center justify-between mb-1">
                      <span>Buyer GSTIN (15 chars)</span>
                      {builderForm.buyerGstin && (
                        <span className={buyerGstinValidation.valid ? 'text-emerald-600' : 'text-red-500'}>
                          {buyerGstinValidation.valid ? 'Valid GSTIN' : 'Invalid'}
                        </span>
                      )}
                    </label>
                    <input
                      type="text"
                      maxLength={15}
                      placeholder="29ABCDE1234F1Z5"
                      value={builderForm.buyerGstin}
                      onChange={(e) => handleBuyerGstinChange(e.target.value)}
                      className={`w-full px-2.5 py-2 rounded-xl bg-white dark:bg-zinc-800 border font-mono uppercase text-neutral-900 dark:text-zinc-100 outline-none ${
                        builderForm.buyerGstin && !buyerGstinValidation.valid
                          ? 'border-red-400'
                          : 'border-neutral-200 dark:border-zinc-700 focus:border-rust-500'
                      }`}
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-semibold text-neutral-500 dark:text-zinc-400 block mb-1">
                      Place of Supply &amp; Tax Type
                    </label>
                    <div className="flex gap-1.5">
                      <select
                        value={builderForm.placeOfSupply}
                        onChange={(e) => handlePlaceOfSupplyChange(e.target.value)}
                        className="flex-1 px-2 py-2 rounded-xl bg-white dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 text-neutral-900 dark:text-zinc-100 outline-none"
                      >
                        {INDIAN_STATE_OPTIONS.map(st => (
                          <option key={st.code} value={st.label}>{st.label}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setBuilderForm(prev => ({
                            ...prev,
                            supplyType: prev.supplyType === 'INTER' ? 'INTRA' : 'INTER'
                          }))
                        }
                        title="Toggle CGST+SGST vs IGST"
                        className="px-2.5 py-2 rounded-xl bg-neutral-900 dark:bg-zinc-700 text-white font-mono text-[10px] font-bold shrink-0"
                      >
                        {builderForm.supplyType === 'INTER' ? 'IGST' : 'CGST+SGST'}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    placeholder="Buyer Phone (optional)"
                    value={builderForm.buyerPhone}
                    onChange={(e) => setBuilderForm({ ...builderForm, buyerPhone: e.target.value })}
                    className="px-2.5 py-2 rounded-xl bg-white dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 text-neutral-900 dark:text-zinc-100 outline-none"
                  />
                  <input
                    type="email"
                    placeholder="Buyer Email (optional)"
                    value={builderForm.buyerEmail}
                    onChange={(e) => setBuilderForm({ ...builderForm, buyerEmail: e.target.value })}
                    className="px-2.5 py-2 rounded-xl bg-white dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 text-neutral-900 dark:text-zinc-100 outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Billing Address"
                    value={builderForm.buyerAddress}
                    onChange={(e) => setBuilderForm({ ...builderForm, buyerAddress: e.target.value })}
                    className="px-2.5 py-2 rounded-xl bg-white dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 text-neutral-900 dark:text-zinc-100 outline-none"
                  />
                </div>
              </div>

              {/* Row 3: Quick Add From Catalog + Line Items Table */}
              <div className="space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="font-display font-bold text-xs text-neutral-900 dark:text-zinc-100 flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-rust-600 dark:text-rust-400" />
                    Line Items ({builderForm.items.length})
                  </span>
                  <button
                    type="button"
                    onClick={handleAddCustomRow}
                    className="px-3 py-1.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-neutral-800 dark:text-zinc-200 font-display font-semibold text-[11px] inline-flex items-center gap-1 self-start"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Custom Line Item
                  </button>
                </div>

                {/* Catalog Quick Picker */}
                <div className="bg-neutral-50 dark:bg-zinc-850/60 border border-neutral-200/80 dark:border-zinc-800 rounded-2xl p-3 space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-2.5" />
                    <input
                      type="text"
                      value={catalogSearch}
                      onChange={(e) => setCatalogSearch(e.target.value)}
                      placeholder="Search your product catalog by name or HSN to add..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 text-xs text-neutral-900 dark:text-zinc-100 outline-none focus:border-rust-500"
                    />
                  </div>
                  {filteredCatalog.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {filteredCatalog.map(prod => (
                        <button
                          key={prod.id}
                          type="button"
                          onClick={() => handleAddCatalogProduct(prod)}
                          className="px-2.5 py-1 rounded-xl bg-white dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 hover:border-rust-500 text-[11px] flex items-center gap-1.5 transition-all"
                        >
                          <Plus className="w-3 h-3 text-rust-600" />
                          <span className="font-semibold text-neutral-800 dark:text-zinc-100">{prod.name}</span>
                          <span className="text-[10px] text-neutral-500 dark:text-zinc-400">
                            {currency}{prod.price} • {prod.taxRate ?? 5}% • Stock: {prod.stock ?? 0}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Editable Line Items */}
                {computedSummary.items.length === 0 ? (
                  <div className="border border-dashed border-neutral-300 dark:border-zinc-700 rounded-2xl p-6 text-center text-neutral-500 dark:text-zinc-400 text-xs">
                    Select products from your catalog above or click &ldquo;Add Custom Line Item&rdquo;.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {computedSummary.items.map((item, idx) => (
                      <div
                        key={item.tempId}
                        className="bg-white dark:bg-zinc-900 border border-neutral-200 dark:border-zinc-800 rounded-2xl p-3 space-y-2"
                      >
                        <div className="grid grid-cols-12 gap-2 items-center">
                          <div className="col-span-12 sm:col-span-4">
                            <label className="text-[9px] text-neutral-400 block">Item #{idx + 1} Description</label>
                            <input
                              type="text"
                              placeholder="Product or service name"
                              value={item.productName}
                              onChange={(e) => handleUpdateRow(item.tempId, 'productName', e.target.value)}
                              className="w-full px-2 py-1.5 rounded-lg bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 font-semibold text-neutral-900 dark:text-zinc-100 outline-none"
                            />
                          </div>
                          <div className="col-span-4 sm:col-span-2">
                            <label className="text-[9px] text-neutral-400 block">HSN/SAC</label>
                            <input
                              type="text"
                              placeholder="5208"
                              value={item.hsnCode}
                              onChange={(e) => handleUpdateRow(item.tempId, 'hsnCode', e.target.value)}
                              className="w-full px-2 py-1.5 rounded-lg bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 font-mono text-neutral-900 dark:text-zinc-100 outline-none"
                            />
                          </div>
                          <div className="col-span-4 sm:col-span-1">
                            <label className="text-[9px] text-neutral-400 block">Qty</label>
                            <input
                              type="number"
                              min="0.01"
                              step="any"
                              value={item.quantity}
                              onChange={(e) => handleUpdateRow(item.tempId, 'quantity', e.target.value)}
                              className="w-full px-2 py-1.5 rounded-lg bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 text-neutral-900 dark:text-zinc-100 outline-none"
                            />
                          </div>
                          <div className="col-span-4 sm:col-span-1">
                            <label className="text-[9px] text-neutral-400 block">Unit</label>
                            <select
                              value={item.unit}
                              onChange={(e) => handleUpdateRow(item.tempId, 'unit', e.target.value)}
                              className="w-full px-1.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 text-neutral-900 dark:text-zinc-100 outline-none"
                            >
                              {UNIT_OPTIONS.map(u => <option key={u} value={u}>{u}</option>)}
                            </select>
                          </div>
                          <div className="col-span-4 sm:col-span-2">
                            <label className="text-[9px] text-neutral-400 block">
                              Rate ({builderForm.pricingMode === 'INCLUSIVE' ? 'Incl' : 'Excl'})
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={item.unitPrice}
                              onChange={(e) => handleUpdateRow(item.tempId, 'unitPrice', e.target.value)}
                              className="w-full px-2 py-1.5 rounded-lg bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 text-neutral-900 dark:text-zinc-100 outline-none"
                            />
                          </div>
                          <div className="col-span-4 sm:col-span-1">
                            <label className="text-[9px] text-neutral-400 block">Disc %</label>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="any"
                              value={item.discountPercent}
                              onChange={(e) => handleUpdateRow(item.tempId, 'discountPercent', e.target.value)}
                              className="w-full px-2 py-1.5 rounded-lg bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 text-neutral-900 dark:text-zinc-100 outline-none"
                            />
                          </div>
                          <div className="col-span-4 sm:col-span-1">
                            <label className="text-[9px] text-neutral-400 block">GST %</label>
                            <select
                              value={item.taxRate}
                              onChange={(e) => handleUpdateRow(item.tempId, 'taxRate', parseFloat(e.target.value))}
                              className="w-full px-1.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 font-semibold text-neutral-900 dark:text-zinc-100 outline-none"
                            >
                              {TAX_RATES.map(r => <option key={r} value={r}>{r}%</option>)}
                            </select>
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-1.5 border-t border-neutral-100 dark:border-zinc-800 text-[11px] tabular-nums">
                          <div className="flex items-center gap-3 text-neutral-500 dark:text-zinc-400 flex-wrap">
                            <span>Taxable: <strong className="text-neutral-800 dark:text-zinc-200">{currency}{item.taxableValue.toFixed(2)}</strong></span>
                            {builderForm.supplyType === 'INTER' ? (
                              <span>IGST: <strong className="text-neutral-800 dark:text-zinc-200">{currency}{item.igstAmount.toFixed(2)}</strong></span>
                            ) : (
                              <span>
                                CGST: <strong className="text-neutral-800 dark:text-zinc-200">{currency}{item.cgstAmount.toFixed(2)}</strong>
                                {' • '}
                                SGST: <strong className="text-neutral-800 dark:text-zinc-200">{currency}{item.sgstAmount.toFixed(2)}</strong>
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2.5">
                            <span className="font-display font-bold text-neutral-900 dark:text-neutral-100">
                              Total: {currency}{item.lineTotal.toFixed(2)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveRow(item.tempId)}
                              className="text-red-500 hover:text-red-700 p-1 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Row 4: Payment, Charges, Notes & Live Summary */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="text-[10px] font-semibold text-neutral-500 dark:text-zinc-400 block mb-1">
                        Shipping / Freight ({currency})
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={builderForm.shippingCharge}
                        onChange={(e) => setBuilderForm({ ...builderForm, shippingCharge: e.target.value })}
                        className="w-full px-2.5 py-2 rounded-xl bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 text-neutral-900 dark:text-zinc-100 outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-neutral-500 dark:text-zinc-400 block mb-1">
                        Payment Mode
                      </label>
                      <select
                        value={builderForm.paymentMode}
                        onChange={(e) => setBuilderForm({ ...builderForm, paymentMode: e.target.value })}
                        className="w-full px-2.5 py-2 rounded-xl bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 text-neutral-900 dark:text-zinc-100 outline-none"
                      >
                        {PAYMENT_MODES.map(m => <option key={m} value={m}>{m}</option>)}
                      </select>
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <label className="text-[10px] font-semibold text-neutral-500 dark:text-zinc-400 flex items-center justify-between mb-1">
                        <span>Paid Amount</span>
                        <button
                          type="button"
                          onClick={() => setBuilderForm({ ...builderForm, paidAmount: computedSummary.grandTotal })}
                          className="text-emerald-600 dark:text-emerald-400 font-bold hover:underline"
                        >
                          Full Paid
                        </button>
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={builderForm.paidAmount}
                        onChange={(e) => setBuilderForm({ ...builderForm, paidAmount: e.target.value })}
                        className="w-full px-2.5 py-2 rounded-xl bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 text-neutral-900 dark:text-zinc-100 outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-4 flex-wrap">
                    <label className="flex items-center gap-1.5 text-xs text-neutral-700 dark:text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={builderForm.deductStock}
                        onChange={(e) => setBuilderForm({ ...builderForm, deductStock: e.target.checked })}
                        className="rounded accent-rust-600"
                      />
                      Deduct linked catalog stock on Issue
                    </label>
                    <label className="flex items-center gap-1.5 text-xs text-neutral-700 dark:text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={builderForm.autoRoundOff}
                        onChange={(e) => setBuilderForm({ ...builderForm, autoRoundOff: e.target.checked })}
                        className="rounded accent-rust-600"
                      />
                      Auto Round-Off to nearest {currency}1
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[10px] font-semibold text-neutral-500 dark:text-zinc-400 block mb-1">
                        Notes (optional)
                      </label>
                      <textarea
                        rows={2}
                        value={builderForm.notes}
                        onChange={(e) => setBuilderForm({ ...builderForm, notes: e.target.value })}
                        placeholder="Delivery instructions or remarks..."
                        className="w-full px-2.5 py-1.5 rounded-xl bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 text-neutral-900 dark:text-zinc-100 outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-neutral-500 dark:text-zinc-400 block mb-1">
                        Terms &amp; Conditions
                      </label>
                      <textarea
                        rows={2}
                        value={builderForm.terms}
                        onChange={(e) => setBuilderForm({ ...builderForm, terms: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-xl bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 text-neutral-900 dark:text-zinc-100 outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Live Summary Card */}
                <div className="lg:col-span-5 bg-neutral-900 text-white rounded-2xl p-4 space-y-2 tabular-nums flex flex-col justify-between">
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between text-neutral-300">
                      <span>Subtotal (Taxable)</span>
                      <span>{currency}{computedSummary.subtotalTaxable.toFixed(2)}</span>
                    </div>
                    {computedSummary.discountTotal > 0 && (
                      <div className="flex justify-between text-emerald-400">
                        <span>Item Discounts</span>
                        <span>-{currency}{computedSummary.discountTotal.toFixed(2)}</span>
                      </div>
                    )}
                    {builderForm.supplyType === 'INTER' ? (
                      <div className="flex justify-between text-neutral-300">
                        <span>IGST Total</span>
                        <span>{currency}{computedSummary.igstTotal.toFixed(2)}</span>
                      </div>
                    ) : (
                      <>
                        <div className="flex justify-between text-neutral-300">
                          <span>CGST Total</span>
                          <span>{currency}{computedSummary.cgstTotal.toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between text-neutral-300">
                          <span>SGST Total</span>
                          <span>{currency}{computedSummary.sgstTotal.toFixed(2)}</span>
                        </div>
                      </>
                    )}
                    {computedSummary.shippingCharge > 0 && (
                      <div className="flex justify-between text-neutral-300">
                        <span>Shipping</span>
                        <span>{currency}{computedSummary.shippingCharge.toFixed(2)}</span>
                      </div>
                    )}
                    {Math.abs(computedSummary.roundOff) > 0.001 && (
                      <div className="flex justify-between text-neutral-400 text-[11px]">
                        <span>Round Off</span>
                        <span>{computedSummary.roundOff >= 0 ? '+' : ''}{computedSummary.roundOff.toFixed(2)}</span>
                      </div>
                    )}
                  </div>

                  <div className="pt-2.5 border-t border-white/15 space-y-1">
                    <div className="flex items-center justify-between font-display font-extrabold text-base">
                      <span>Grand Total</span>
                      <span>
                        {currency}{computedSummary.grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                    <p className="text-[10px] text-neutral-400 leading-snug">
                      {numberToIndianWords(computedSummary.grandTotal)}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Builder Footer Actions */}
            <div className="px-5 py-3.5 border-t border-neutral-200 dark:border-zinc-800 bg-neutral-50 dark:bg-zinc-950/60 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsBuilderOpen(false)}
                className="px-4 py-2 rounded-xl bg-neutral-200/70 dark:bg-zinc-800 text-neutral-700 dark:text-zinc-300 font-display font-semibold text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleSaveBuilder('Draft', false)}
                className="px-4 py-2 rounded-xl bg-white dark:bg-zinc-800 border border-neutral-300 dark:border-zinc-700 text-neutral-800 dark:text-zinc-200 font-display font-semibold text-xs"
              >
                Save as Draft
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleSaveBuilder('Issued', false)}
                className="px-4 py-2 rounded-xl bg-neutral-900 dark:bg-zinc-100 text-white dark:text-neutral-900 font-display font-bold text-xs"
              >
                Save &amp; Issue
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleSaveBuilder('Issued', true)}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-rust-700 via-rust-600 to-copper-600 text-white font-display font-bold text-xs shadow-spray-rust flex items-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" /> Issue &amp; Preview PDF
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* RECORD PAYMENT MODAL */}
      <ModalPortal
        isOpen={Boolean(paymentModalInvoice)}
        onClose={() => setPaymentModalInvoice(null)}
        closeOnBackdropClick
      >
        {paymentModalInvoice && (
          <form
            onSubmit={handleSubmitPayment}
            className="bg-white dark:bg-zinc-900 border border-neutral-200 dark:border-zinc-800 rounded-3xl max-w-sm w-full p-5 space-y-4 shadow-2xl text-xs animate-scale-up"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-sm text-neutral-900 dark:text-neutral-100">
                Record Payment — {paymentModalInvoice.invoiceNumber}
              </h3>
              <button
                type="button"
                onClick={() => setPaymentModalInvoice(null)}
                className="p-1 text-neutral-400 hover:text-neutral-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-neutral-50 dark:bg-zinc-850/60 border border-neutral-200 dark:border-zinc-800 space-y-1 tabular-nums">
              <div className="flex justify-between">
                <span className="text-neutral-500">Invoice Total:</span>
                <span className="font-bold">{currency}{paymentModalInvoice.grandTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">Currently Paid:</span>
                <span className="font-semibold text-emerald-600">{currency}{(paymentModalInvoice.paidAmount || 0).toFixed(2)}</span>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-semibold text-neutral-600 dark:text-zinc-400 flex justify-between mb-1">
                  <span>Total Paid Amount ({currency})</span>
                  <button
                    type="button"
                    onClick={() => setPaymentInput({ ...paymentInput, paidAmount: String(paymentModalInvoice.grandTotal) })}
                    className="text-rust-600 font-bold hover:underline"
                  >
                    Mark Full Paid
                  </button>
                </label>
                <input
                  type="number"
                  min="0"
                  max={paymentModalInvoice.grandTotal}
                  step="any"
                  value={paymentInput.paidAmount}
                  onChange={(e) => setPaymentInput({ ...paymentInput, paidAmount: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 font-bold outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-neutral-600 dark:text-zinc-400 block mb-1">
                  Payment Mode
                </label>
                <select
                  value={paymentInput.paymentMode}
                  onChange={(e) => setPaymentInput({ ...paymentInput, paymentMode: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 font-semibold outline-none"
                >
                  {PAYMENT_MODES.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPaymentModalInvoice(null)}
                className="flex-1 py-2.5 rounded-xl bg-neutral-100 dark:bg-zinc-800 font-display font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-display font-bold"
              >
                Save Payment
              </button>
            </div>
          </form>
        )}
      </ModalPortal>

      {/* ADD / EDIT BUYER MODAL */}
      <ModalPortal
        isOpen={Boolean(buyerModal)}
        onClose={() => setBuyerModal(null)}
        closeOnBackdropClick
      >
        {buyerModal && (
          <form
            onSubmit={handleSaveBuyerModal}
            className="bg-white dark:bg-zinc-900 border border-neutral-200 dark:border-zinc-800 rounded-3xl max-w-md w-full p-5 space-y-3.5 shadow-2xl text-xs max-h-[90vh] overflow-y-auto animate-scale-up"
          >
            <div className="flex items-center justify-between pb-2 border-b border-neutral-100 dark:border-zinc-800">
              <h3 className="font-display font-bold text-sm text-neutral-900 dark:text-neutral-100">
                {buyerModal.mode === 'edit' ? 'Edit B2B Buyer' : 'Add New B2B Buyer'}
              </h3>
              <button
                type="button"
                onClick={() => setBuyerModal(null)}
                className="p-1 text-neutral-400 hover:text-neutral-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <div>
                <label className="text-[10px] font-semibold text-neutral-500 block mb-1">Business / Legal Name *</label>
                <input
                  type="text"
                  required
                  value={buyerModal.data.businessName}
                  onChange={(e) => setBuyerModal({ ...buyerModal, data: { ...buyerModal.data, businessName: e.target.value } })}
                  placeholder="e.g. Anand Wholesale Traders"
                  className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 font-semibold outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-semibold text-neutral-500 block mb-1">GSTIN (15 chars)</label>
                  <input
                    type="text"
                    maxLength={15}
                    value={buyerModal.data.gstin}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      const check = validateGSTIN(val);
                      setBuyerModal({
                        ...buyerModal,
                        data: {
                          ...buyerModal.data,
                          gstin: val,
                          stateCode: check.stateLabel || buyerModal.data.stateCode
                        }
                      });
                    }}
                    placeholder="29ABCDE1234F1Z5"
                    className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 font-mono uppercase outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-neutral-500 block mb-1">State / Place of Supply</label>
                  <select
                    value={buyerModal.data.stateCode}
                    onChange={(e) => setBuyerModal({ ...buyerModal, data: { ...buyerModal.data, stateCode: e.target.value } })}
                    className="w-full px-2.5 py-2 rounded-xl bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 outline-none"
                  >
                    {INDIAN_STATE_OPTIONS.map(s => (
                      <option key={s.code} value={s.label}>{s.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-semibold text-neutral-500 block mb-1">Phone</label>
                  <input
                    type="text"
                    value={buyerModal.data.phone}
                    onChange={(e) => setBuyerModal({ ...buyerModal, data: { ...buyerModal.data, phone: e.target.value } })}
                    className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-neutral-500 block mb-1">Email</label>
                  <input
                    type="email"
                    value={buyerModal.data.email}
                    onChange={(e) => setBuyerModal({ ...buyerModal, data: { ...buyerModal.data, email: e.target.value } })}
                    className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-semibold text-neutral-500 block mb-1">Billing Address</label>
                <textarea
                  rows={2}
                  value={buyerModal.data.billingAddress}
                  onChange={(e) => setBuyerModal({ ...buyerModal, data: { ...buyerModal.data, billingAddress: e.target.value } })}
                  className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 outline-none"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBuyerModal(null)}
                className="flex-1 py-2.5 rounded-xl bg-neutral-100 dark:bg-zinc-800 font-display font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-rust-700 to-copper-600 text-white font-display font-bold"
              >
                Save Buyer
              </button>
            </div>
          </form>
        )}
      </ModalPortal>

      {/* A4 INVOICE PRINT & PDF PREVIEW MODAL */}
      <B2BInvoicePrintPreview
        invoice={previewInvoice}
        shopProfile={shopProfile}
        onClose={() => setPreviewInvoice(null)}
      />
    </div>
  );
};
