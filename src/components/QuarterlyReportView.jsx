import React, { useMemo, useState } from 'react';
import {
  CalendarRange,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Package,
  Search,
  IndianRupee,
  Receipt
} from 'lucide-react';
import { calculateQuarterlyB2CReport } from '../utils/quarterlyReport';

const formatNum = (val, maxDecimals = 2) => {
  if (val === null || val === undefined || val === '') return '—';
  const num = Number(val);
  if (!Number.isFinite(num)) return '—';
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals
  });
};

export const QuarterlyReportView = ({
  quarterInfo,
  zReports = [],
  products = [],
  shopProfile = {},
  onDownloadCSV,
  onDownloadExcel
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const currency = shopProfile?.currency || '₹';

  const reportData = useMemo(
    () => calculateQuarterlyB2CReport(quarterInfo, zReports, products, shopProfile),
    [quarterInfo, zReports, products, shopProfile]
  );

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return reportData.rows;
    return reportData.rows.filter(
      r =>
        r.description.toLowerCase().includes(q) ||
        String(r.hsnCode).toLowerCase().includes(q)
    );
  }, [reportData.rows, searchQuery]);

  if (reportData.reportCount === 0 || reportData.rows.length === 0) {
    return (
      <div className="bg-white dark:bg-zinc-900 rounded-3xl p-8 border border-neutral-200/80 dark:border-zinc-800/80 text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-rust-50 dark:bg-rust-950/60 border border-rust-200 dark:border-rust-800/60 text-rust-600 dark:text-rust-400 flex items-center justify-center mx-auto shadow-spray-rust">
          <CalendarRange className="w-5 h-5 stroke-[1.8]" />
        </div>
        <div>
          <h3 className="font-display font-bold text-sm text-neutral-900 dark:text-neutral-100">
            No Quarterly Data for {quarterInfo?.label}
          </h3>
          <p className="text-xs text-neutral-600 dark:text-zinc-400 mt-1 max-w-sm mx-auto">
            Log or upload daily sales Z-Reports during {quarterInfo?.monthLabels?.join(', ')} to generate your cumulative B2C quarterly report.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Quarter Coverage & Quick Export Card */}
      <div className="bg-white dark:bg-zinc-900 rounded-3xl p-4 border border-neutral-200/80 dark:border-zinc-800/80 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-[10px] font-display font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Cumulative B2C Quarterly Summary • {quarterInfo.fyLabel}
              </span>
            </div>
            <h3 className="font-display font-bold text-sm text-neutral-900 dark:text-neutral-100 mt-0.5">
              {quarterInfo.label} ({reportData.reportCount} {reportData.reportCount === 1 ? 'Report' : 'Reports'})
            </h3>
          </div>

          <div className="flex items-center gap-1.5 print:hidden">
            <button
              type="button"
              onClick={onDownloadCSV}
              className="py-1.5 px-3 rounded-full bg-gradient-to-r from-rust-700 to-copper-600 text-white font-display font-semibold text-[11px] flex items-center gap-1.5 transition-all shadow-spray-rust hover:opacity-95 active:scale-95"
              title="Download Quarterly B2C CSV"
            >
              <Download className="w-3 h-3" />
              CSV
            </button>
            <button
              type="button"
              onClick={onDownloadExcel}
              className="py-1.5 px-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-display font-semibold text-[11px] flex items-center gap-1.5 transition-all shadow-sm active:scale-95"
              title="Download Quarterly Excel Workbook (.xlsx)"
            >
              <FileSpreadsheet className="w-3 h-3" />
              Excel
            </button>
          </div>
        </div>

        {/* 3-Month Coverage Pills */}
        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-neutral-100 dark:border-zinc-800/80">
          {reportData.monthlySummaries.map(ms => {
            const hasData = ms.reportCount > 0;
            return (
              <div
                key={ms.month}
                className={`p-2 rounded-2xl border text-center transition-colors ${
                  hasData
                    ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-800/40'
                    : 'bg-neutral-50 dark:bg-zinc-850/40 border-neutral-200/60 dark:border-zinc-800/60 opacity-60'
                }`}
              >
                <div className="flex items-center justify-center gap-1 text-[10px] font-display font-bold text-neutral-800 dark:text-zinc-200">
                  {hasData && <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />}
                  <span>{ms.monthLabel}</span>
                </div>
                <p className="text-[10px] text-neutral-500 dark:text-zinc-400 mt-0.5">
                  {hasData ? `${ms.reportCount} rep • ${currency}${formatNum(ms.totalValue, 0)}` : 'No reports'}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4 Summary Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="bg-white dark:bg-zinc-900 rounded-3xl p-3.5 border border-neutral-200/80 dark:border-zinc-800/80 shadow-2xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-medium text-neutral-500 dark:text-zinc-400 uppercase tracking-wider">
              Total Value
            </span>
            <IndianRupee className="w-3.5 h-3.5 text-rust-600 dark:text-rust-400" />
          </div>
          <p className="font-display font-bold text-base sm:text-lg text-neutral-900 dark:text-neutral-100">
            {currency}{formatNum(reportData.totals.totalValue)}
          </p>
          <span className="text-[10px] text-neutral-500 dark:text-zinc-400 block">
            Cumulative B2C sales
          </span>
        </div>

        <div className="bg-white dark:bg-zinc-900 rounded-3xl p-3.5 border border-neutral-200/80 dark:border-zinc-800/80 shadow-2xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-medium text-neutral-500 dark:text-zinc-400 uppercase tracking-wider">
              Taxable Amount
            </span>
            <Receipt className="w-3.5 h-3.5 text-neutral-500" />
          </div>
          <p className="font-display font-bold text-base sm:text-lg text-neutral-900 dark:text-neutral-100">
            {currency}{formatNum(reportData.totals.taxableAmount)}
          </p>
          <span className="text-[10px] text-neutral-500 dark:text-zinc-400 block">
            Net pre-tax turnover
          </span>
        </div>

        <div className="bg-white dark:bg-zinc-900 rounded-3xl p-3.5 border border-rust-200/80 dark:border-rust-800/60 bg-gradient-to-br from-rust-50/40 via-transparent to-transparent dark:from-rust-950/20 shadow-2xs space-y-1">
          <span className="text-[10px] font-medium text-rust-700 dark:text-rust-300 uppercase tracking-wider block">
            SGST + CGST
          </span>
          <p className="font-display font-bold text-base sm:text-lg text-rust-700 dark:text-rust-300">
            {currency}{formatNum(reportData.totals.totalTax)}
          </p>
          <div className="text-[10px] text-rust-700/80 dark:text-rust-300/80">
            SGST: {currency}{formatNum(reportData.totals.sgst)} • CGST: {currency}{formatNum(reportData.totals.cgst)}
          </div>
        </div>

        <div className="bg-white dark:bg-zinc-900 rounded-3xl p-3.5 border border-neutral-200/80 dark:border-zinc-800/80 shadow-2xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-medium text-neutral-500 dark:text-zinc-400 uppercase tracking-wider">
              Sales Quantity
            </span>
            <Package className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="font-display font-bold text-base sm:text-lg text-neutral-900 dark:text-neutral-100">
            {reportData.totals.totalQuantity.toLocaleString('en-IN')}
          </p>
          <span className="text-[10px] text-neutral-500 dark:text-zinc-400 block">
            Across {reportData.rows.length} B2C items
          </span>
        </div>
      </div>

      {/* Cumulative B2C Itemized Table */}
      <div className="bg-white dark:bg-zinc-900 rounded-3xl p-4 border border-neutral-200/80 dark:border-zinc-800/80 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-neutral-100 dark:border-zinc-800">
          <div>
            <h4 className="font-display font-bold text-xs text-neutral-900 dark:text-neutral-100">
              B2C Cumulative Item Breakdown ({filteredRows.length})
            </h4>
            <p className="text-[10px] text-neutral-500 dark:text-zinc-400">
              Combined quantities, total value & GST split for {quarterInfo.shortLabel}
            </p>
          </div>

          <div className="relative w-full sm:w-52 print:hidden">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search item or HSN..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl text-xs bg-neutral-50 dark:bg-zinc-800 border border-neutral-200 dark:border-zinc-700 text-neutral-900 dark:text-zinc-100 outline-none focus:border-rust-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto -mx-2 px-2">
          <table className="w-full text-left text-[11px] border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-zinc-800 text-neutral-600 dark:text-zinc-400 font-display font-semibold uppercase text-[10px]">
                <th className="py-2 px-2">Type</th>
                <th className="py-2 px-2">HSN Code</th>
                <th className="py-2 px-2">Description</th>
                <th className="py-2 px-2 text-right">Price/Unit</th>
                <th className="py-2 px-2 text-right">Sales Qty</th>
                <th className="py-2 px-2 text-right">Total Value</th>
                <th className="py-2 px-2 text-right">GST</th>
                <th className="py-2 px-2 text-right">Taxable Amt</th>
                <th className="py-2 px-2 text-right">IGST</th>
                <th className="py-2 px-2 text-right">SGST</th>
                <th className="py-2 px-2 text-right">CGST</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-zinc-800/60">
              {filteredRows.map((row, idx) => (
                <tr
                  key={`${row.description}_${row.hsnCode}_${idx}`}
                  className="hover:bg-neutral-50/80 dark:hover:bg-zinc-850/50 transition-colors"
                >
                  <td className="py-2 px-2 font-mono text-[10px] font-semibold text-neutral-600 dark:text-zinc-400">
                    {row.type}
                  </td>
                  <td className="py-2 px-2 font-mono text-[10px] text-neutral-800 dark:text-zinc-200">
                    {row.hsnCode}
                  </td>
                  <td className="py-2 px-2 font-medium text-neutral-900 dark:text-neutral-100">
                    {row.description}
                  </td>
                  <td className="py-2 px-2 text-right font-mono text-neutral-700 dark:text-zinc-300">
                    {formatNum(row.pricePerUnit)}
                  </td>
                  <td className="py-2 px-2 text-right font-display font-semibold text-neutral-900 dark:text-neutral-100">
                    {row.quantity.toLocaleString('en-IN')}
                  </td>
                  <td className="py-2 px-2 text-right font-display font-bold text-neutral-900 dark:text-neutral-100">
                    {formatNum(row.totalValue)}
                  </td>
                  <td className="py-2 px-2 text-right font-mono text-neutral-600 dark:text-zinc-400">
                    {row.gstDecimal}
                  </td>
                  <td className="py-2 px-2 text-right font-mono text-neutral-800 dark:text-zinc-200">
                    {formatNum(row.taxableAmount, 2)}
                  </td>
                  <td className="py-2 px-2 text-right font-mono text-neutral-400 dark:text-zinc-600">
                    —
                  </td>
                  <td className="py-2 px-2 text-right font-mono text-rust-700 dark:text-rust-400">
                    {formatNum(row.sgst, 3)}
                  </td>
                  <td className="py-2 px-2 text-right font-mono text-rust-700 dark:text-rust-400">
                    {formatNum(row.cgst, 3)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-neutral-300 dark:border-zinc-700 bg-neutral-50/90 dark:bg-zinc-800/60 font-display font-extrabold text-neutral-900 dark:text-white">
                <td className="py-2.5 px-2" colSpan={4}>TOTAL</td>
                <td className="py-2.5 px-2 text-right">
                  {reportData.totals.totalQuantity.toLocaleString('en-IN')}
                </td>
                <td className="py-2.5 px-2 text-right">
                  {currency}{formatNum(reportData.totals.totalValue)}
                </td>
                <td className="py-2.5 px-2" />
                <td className="py-2.5 px-2 text-right">
                  {currency}{formatNum(reportData.totals.taxableAmount)}
                </td>
                <td className="py-2.5 px-2 text-right text-neutral-400">—</td>
                <td className="py-2.5 px-2 text-right text-rust-700 dark:text-rust-400">
                  {currency}{formatNum(reportData.totals.sgst)}
                </td>
                <td className="py-2.5 px-2 text-right text-rust-700 dark:text-rust-400">
                  {currency}{formatNum(reportData.totals.cgst)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
