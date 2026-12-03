import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { X, Download, Printer, Share2, CheckCircle2, Ban, QrCode, Landmark } from 'lucide-react';
import {
  numberToIndianWords,
  getStateFromGstinOrCode,
  generateInvoiceWhatsAppText,
  buildUpiPaymentUri
} from '../utils/b2bInvoiceUtils';
import { downloadInvoicePdf } from '../utils/invoicePdf';
import { ModalPortal } from './ModalPortal';

export const B2BInvoicePrintPreview = ({ invoice, shopProfile = {}, onClose }) => {
  const [qrDataUrl, setQrDataUrl] = useState('');

  useEffect(() => {
    let active = true;
    const upiUri = invoice ? buildUpiPaymentUri(invoice, shopProfile) : '';
    if (!upiUri) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(upiUri, { width: 240, margin: 1 })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [invoice, shopProfile.upiId, shopProfile.name]);

  if (!invoice) return null;

  const currency = shopProfile.currency || '₹';
  const isInter = invoice.supplyType === 'INTER';
  const sellerState = getStateFromGstinOrCode(shopProfile.gstin, '');
  const balanceDue = Math.max(0, (invoice.grandTotal || 0) - (invoice.paidAmount || 0));
  const hasBankDetails = Boolean(
    shopProfile.bankName ||
    shopProfile.bankAccountNo ||
    shopProfile.bankIfsc ||
    shopProfile.bankBranch ||
    shopProfile.upiId
  );

  const handlePrint = () => {
    document.body.classList.add('printing-b2b-invoice');
    const cleanup = () => {
      document.body.classList.remove('printing-b2b-invoice');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => {
      window.print();
      setTimeout(cleanup, 1000);
    }, 60);
  };

  const handleDownloadPdf = () => {
    downloadInvoicePdf(invoice, shopProfile);
  };

  const handleShareWhatsApp = () => {
    const text = generateInvoiceWhatsAppText(invoice, shopProfile);
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
  };

  return (
    <ModalPortal
      isOpen={Boolean(invoice)}
      onClose={onClose}
      align="column-top"
      backdropClassName="bg-black/70 backdrop-blur-md print:bg-transparent print:backdrop-blur-none"
      containerClassName="p-2 sm:p-6 print:p-0"
      zIndexClass="z-[60]"
    >
      {/* Top Toolbar */}
      <div className="w-full max-w-4xl mb-3 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-zinc-900 border border-neutral-200 dark:border-zinc-800 rounded-2xl px-4 py-2.5 shadow-xl print:hidden sticky top-2 z-10">
        <div className="flex items-center gap-2">
          <span className="font-display font-bold text-xs sm:text-sm text-neutral-900 dark:text-neutral-100">
            {invoice.invoiceNumber}
          </span>
          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
            invoice.status === 'Paid'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
              : invoice.status === 'Cancelled'
              ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800'
              : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
          }`}>
            {invoice.status}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleShareWhatsApp}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-display font-semibold text-xs flex items-center gap-1.5 shadow-sm"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">WhatsApp</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="px-3 py-1.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-neutral-800 dark:text-zinc-200 font-display font-semibold text-xs flex items-center gap-1.5 border border-neutral-200 dark:border-zinc-700"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-rust-700 to-copper-600 hover:opacity-95 text-white font-display font-bold text-xs flex items-center gap-1.5 shadow-spray-rust"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download PDF</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-zinc-800"
            aria-label="Close Preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Crisp A4 White Invoice Paper */}
      <div
        id="b2b-invoice-print-sheet"
        className="w-full max-w-4xl bg-white text-neutral-900 rounded-2xl shadow-2xl border border-neutral-200 p-5 sm:p-8 space-y-5 relative overflow-hidden"
      >
        {invoice.status === 'Cancelled' && (
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center opacity-10">
            <div className="border-4 border-red-600 text-red-600 font-display font-black text-5xl sm:text-7xl px-8 py-3 -rotate-12 tracking-widest flex items-center gap-3">
              <Ban className="w-12 h-12" /> CANCELLED
            </div>
          </div>
        )}

        {/* Top Tax Invoice Band */}
        <div className="flex items-center justify-between bg-neutral-900 text-white px-4 py-2.5 rounded-xl">
          <span className="font-display font-bold text-sm tracking-wider uppercase">Tax Invoice</span>
          <span className="text-[10px] tracking-wider uppercase text-neutral-300">Original for Recipient</span>
        </div>

        {/* Seller + Invoice Metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
          <div className="sm:col-span-7 space-y-1">
            <h1 className="font-display font-extrabold text-lg sm:text-xl text-neutral-900">
              {shopProfile.name || 'Retail Store'}
            </h1>
            {shopProfile.gstin && (
              <p className="text-xs font-mono font-bold text-neutral-800">
                GSTIN: {shopProfile.gstin}
              </p>
            )}
            {sellerState && (
              <p className="text-[11px] text-neutral-600">State: {sellerState}</p>
            )}
            {shopProfile.address && (
              <p className="text-xs text-neutral-600 whitespace-pre-line">{shopProfile.address}</p>
            )}
            {(shopProfile.phone || shopProfile.email) && (
              <p className="text-[11px] text-neutral-600">
                {[shopProfile.phone ? `Ph: ${shopProfile.phone}` : '', shopProfile.email || ''].filter(Boolean).join(' • ')}
              </p>
            )}
          </div>

          <div className="sm:col-span-5 bg-neutral-50 border border-neutral-200 rounded-xl p-3 text-xs space-y-1.5">
            <div className="flex justify-between">
              <span className="text-neutral-500">Invoice No:</span>
              <span className="font-mono font-bold text-neutral-900">{invoice.invoiceNumber}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Invoice Date:</span>
              <span className="font-semibold text-neutral-900">{invoice.invoiceDate}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Due Date:</span>
              <span className="font-semibold text-neutral-900">{invoice.dueDate || 'On Receipt'}</span>
            </div>
            {invoice.poNumber && (
              <div className="flex justify-between">
                <span className="text-neutral-500">PO / Reference:</span>
                <span className="font-semibold text-neutral-900">{invoice.poNumber}</span>
              </div>
            )}
            <div className="flex justify-between pt-1 border-t border-neutral-200">
              <span className="text-neutral-500">Tax Mode:</span>
              <span className="font-semibold text-neutral-900">
                {isInter ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)'}
              </span>
            </div>
          </div>
        </div>

        {/* Bill To Party */}
        <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
          <div className="space-y-0.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block">
              Bill To (Recipient)
            </span>
            <p className="font-display font-bold text-sm text-neutral-900">{invoice.buyerName}</p>
            <p className="text-xs font-mono font-semibold text-neutral-800">
              GSTIN: {invoice.buyerGstin || 'Unregistered / Consumer'}
            </p>
            {invoice.buyerAddress && (
              <p className="text-xs text-neutral-600 whitespace-pre-line">{invoice.buyerAddress}</p>
            )}
            {(invoice.buyerPhone || invoice.buyerEmail) && (
              <p className="text-[11px] text-neutral-600">
                {[invoice.buyerPhone ? `Ph: ${invoice.buyerPhone}` : '', invoice.buyerEmail || ''].filter(Boolean).join(' • ')}
              </p>
            )}
          </div>

          <div className="sm:text-right shrink-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block">
              Place of Supply
            </span>
            <span className="text-xs font-semibold text-neutral-900">
              {invoice.placeOfSupply || sellerState || '-'}
            </span>
          </div>
        </div>

        {/* Itemized GST Table */}
        <div className="overflow-x-auto border border-neutral-200 rounded-xl">
          <table className="w-full text-left text-[11px] border-collapse">
            <thead>
              <tr className="bg-neutral-900 text-white font-semibold">
                <th className="py-2 px-2.5 text-center w-8">#</th>
                <th className="py-2 px-2.5">Item Description</th>
                <th className="py-2 px-2 text-center">HSN/SAC</th>
                <th className="py-2 px-2 text-right">Qty</th>
                <th className="py-2 px-2 text-right">Rate</th>
                <th className="py-2 px-2 text-center">Disc</th>
                <th className="py-2 px-2 text-right">Taxable</th>
                {isInter ? (
                  <th className="py-2 px-2 text-right">IGST</th>
                ) : (
                  <>
                    <th className="py-2 px-2 text-right">CGST</th>
                    <th className="py-2 px-2 text-right">SGST</th>
                  </>
                )}
                <th className="py-2 px-2.5 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 tabular-nums">
              {(invoice.items || []).map((it, idx) => (
                <tr key={it.id || idx} className="hover:bg-neutral-50/60">
                  <td className="py-2 px-2.5 text-center text-neutral-500">{idx + 1}</td>
                  <td className="py-2 px-2.5 font-semibold text-neutral-900">{it.productName}</td>
                  <td className="py-2 px-2 text-center font-mono text-neutral-700">{it.hsnCode || '-'}</td>
                  <td className="py-2 px-2 text-right">
                    {it.quantity} {it.unit || 'pcs'}
                  </td>
                  <td className="py-2 px-2 text-right">{currency}{(Number(it.unitPrice) || 0).toFixed(2)}</td>
                  <td className="py-2 px-2 text-center text-neutral-600">
                    {it.discountPercent ? `${it.discountPercent}%` : '—'}
                  </td>
                  <td className="py-2 px-2 text-right font-medium">
                    {currency}{(Number(it.taxableValue) || 0).toFixed(2)}
                  </td>
                  {isInter ? (
                    <td className="py-2 px-2 text-right text-neutral-700">
                      {currency}{(Number(it.igstAmount) || 0).toFixed(2)}
                      <span className="text-[9px] text-neutral-500 block">@{it.taxRate}%</span>
                    </td>
                  ) : (
                    <>
                      <td className="py-2 px-2 text-right text-neutral-700">
                        {currency}{(Number(it.cgstAmount) || 0).toFixed(2)}
                        <span className="text-[9px] text-neutral-500 block">@{(Number(it.taxRate) || 0) / 2}%</span>
                      </td>
                      <td className="py-2 px-2 text-right text-neutral-700">
                        {currency}{(Number(it.sgstAmount) || 0).toFixed(2)}
                        <span className="text-[9px] text-neutral-500 block">@{(Number(it.taxRate) || 0) / 2}%</span>
                      </td>
                    </>
                  )}
                  <td className="py-2 px-2.5 text-right font-bold text-neutral-900">
                    {currency}{(Number(it.lineTotal) || 0).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Bottom Split: Words + Bank + Terms | Totals + Signatory */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 pt-1">
          <div className="sm:col-span-7 space-y-3 text-xs">
            <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block mb-0.5">
                Invoice Total (In Words)
              </span>
              <p className="font-semibold text-neutral-900">
                {numberToIndianWords(invoice.grandTotal)}
              </p>
            </div>

            {hasBankDetails && (
              <div className="border border-neutral-200 rounded-xl p-3 bg-neutral-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[11px]">
                <div className="space-y-1 flex-1 min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 flex items-center gap-1 mb-1">
                    <Landmark className="w-3 h-3" /> Bank &amp; UPI Payment Details
                  </span>
                  {shopProfile.bankName && (
                    <p>
                      <span className="text-neutral-500">Bank Name:</span>{' '}
                      <span className="font-semibold text-neutral-900">{shopProfile.bankName}</span>
                    </p>
                  )}
                  {shopProfile.bankBranch && (
                    <p>
                      <span className="text-neutral-500">Branch:</span>{' '}
                      <span className="font-semibold text-neutral-900">{shopProfile.bankBranch}</span>
                    </p>
                  )}
                  {shopProfile.bankAccountNo && (
                    <p className="font-mono">
                      <span className="text-neutral-500 font-sans">A/C No:</span>{' '}
                      <span className="font-bold text-neutral-900">{shopProfile.bankAccountNo}</span>
                    </p>
                  )}
                  {shopProfile.bankIfsc && (
                    <p className="font-mono">
                      <span className="text-neutral-500 font-sans">IFSC Code:</span>{' '}
                      <span className="font-bold text-neutral-900">{shopProfile.bankIfsc}</span>
                    </p>
                  )}
                  {shopProfile.upiId && (
                    <p className="font-mono">
                      <span className="text-neutral-500 font-sans">UPI ID:</span>{' '}
                      <span className="font-bold text-neutral-900">{shopProfile.upiId}</span>
                    </p>
                  )}
                </div>

                {qrDataUrl && (
                  <div className="shrink-0 flex flex-col items-center bg-white border border-neutral-200 rounded-xl p-2 text-center">
                    <img
                      src={qrDataUrl}
                      alt={`UPI QR Code for ${shopProfile.upiId}`}
                      className="w-24 h-24 object-contain"
                    />
                    <span className="text-[9px] font-bold uppercase tracking-wider text-neutral-700 mt-1 flex items-center gap-1">
                      <QrCode className="w-2.5 h-2.5" /> Scan &amp; Pay UPI
                    </span>
                    {balanceDue > 0 && invoice.status !== 'Paid' && invoice.status !== 'Cancelled' && (
                      <span className="text-[9px] font-mono font-semibold text-neutral-600">
                        {currency}{balanceDue.toFixed(2)}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {invoice.notes && (
              <div className="text-[11px] text-neutral-700">
                <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block">Notes</span>
                <p className="whitespace-pre-line">{invoice.notes}</p>
              </div>
            )}

            {(invoice.terms || shopProfile.invoiceTerms) && (
              <div className="text-[10px] text-neutral-500 leading-relaxed">
                <span className="font-bold uppercase tracking-wider block text-neutral-600">Terms & Conditions</span>
                <p className="whitespace-pre-line">{invoice.terms || shopProfile.invoiceTerms}</p>
              </div>
            )}
          </div>

          <div className="sm:col-span-5 flex flex-col justify-between space-y-4">
            <div className="border border-neutral-200 rounded-xl overflow-hidden text-xs tabular-nums">
              <div className="p-3 space-y-1.5 bg-neutral-50">
                <div className="flex justify-between">
                  <span className="text-neutral-600">Taxable Value</span>
                  <span className="font-semibold">{currency}{(invoice.subtotalTaxable || 0).toFixed(2)}</span>
                </div>
                {isInter ? (
                  <div className="flex justify-between">
                    <span className="text-neutral-600">IGST Total</span>
                    <span className="font-semibold">{currency}{(invoice.igstTotal || 0).toFixed(2)}</span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between">
                      <span className="text-neutral-600">CGST Total</span>
                      <span className="font-semibold">{currency}{(invoice.cgstTotal || 0).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-neutral-600">SGST Total</span>
                      <span className="font-semibold">{currency}{(invoice.sgstTotal || 0).toFixed(2)}</span>
                    </div>
                  </>
                )}
                {(invoice.shippingCharge || 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-neutral-600">Shipping / Freight</span>
                    <span className="font-semibold">{currency}{invoice.shippingCharge.toFixed(2)}</span>
                  </div>
                )}
                {Math.abs(invoice.roundOff || 0) > 0.001 && (
                  <div className="flex justify-between text-[11px] text-neutral-500">
                    <span>Round Off</span>
                    <span>{invoice.roundOff >= 0 ? '+' : ''}{Number(invoice.roundOff).toFixed(2)}</span>
                  </div>
                )}
              </div>

              <div className="bg-neutral-900 text-white px-3 py-2.5 flex items-center justify-between font-display font-bold text-sm">
                <span>Grand Total</span>
                <span>
                  {currency}{(invoice.grandTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>

              {(invoice.paidAmount || 0) > 0 && (
                <div className="px-3 py-2 bg-white border-t border-neutral-200 space-y-1 text-[11px]">
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span className="flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Paid ({invoice.paymentMode || 'Received'})
                    </span>
                    <span>{currency}{invoice.paidAmount.toFixed(2)}</span>
                  </div>
                  <div className={`flex justify-between font-bold ${balanceDue > 0 ? 'text-red-600' : 'text-neutral-700'}`}>
                    <span>Balance Due</span>
                    <span>{currency}{balanceDue.toFixed(2)}</span>
                  </div>
                </div>
              )}
            </div>

            <div className="text-right pt-6 border-t border-dashed border-neutral-200">
              <p className="text-[11px] text-neutral-600">For {shopProfile.name || 'Retail Store'}</p>
              <p className="text-xs font-display font-bold text-neutral-900 mt-8">Authorized Signatory</p>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
