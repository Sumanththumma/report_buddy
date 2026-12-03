import React, { useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { detectCatalogDuplicates, parseDecimalQty, roundQty } from '../utils/productMatcher';
import {
  Camera,
  CalendarDays,
  BarChart3,
  CheckCircle2,
  ChevronRight,
  ArrowUpRight,
  FileText,
  AlertTriangle,
  Package
} from 'lucide-react';

export const DashboardTab = () => {
  const {
    zReports,
    b2bInvoices,
    products,
    shopProfile,
    setActiveTab,
    setSelectedJournalDate,
    dbStatus
  } = useApp();

  const { user } = useAuth();
  const currency = shopProfile.currency || '₹';

  const todayStr = new Date().toISOString().split('T')[0];
  const todayReport = zReports.find(r => r.date === todayStr);

  const currentMonthStr = todayStr.substring(0, 7);
  const currentMonthReports = zReports.filter(r => r.date.startsWith(currentMonthStr));
  const currentMonthRevenue = currentMonthReports.reduce((acc, r) => acc + (parseFloat(r.netSales) || 0), 0);
  const currentMonthUnits = roundQty(
    currentMonthReports.reduce((acc, r) => acc + parseDecimalQty(r.totalItemsSold, 0), 0)
  );

  const duplicateCount = useMemo(() => detectCatalogDuplicates(products).length, [products]);

  const formattedToday = new Date().toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric'
  });

  const getGreeting = () => {
    const hour = new Date().getHours();
    const name = user?.owner_name || 'Retailer';
    if (hour < 12) return `Good morning, ${name}`;
    if (hour < 17) return `Good afternoon, ${name}`;
    return `Good evening, ${name}`;
  };

  return (
    <div className="space-y-5 pb-24">
      {/* Greeting & Status */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-xl tracking-tight text-neutral-900 dark:text-zinc-100">
            {getGreeting()}
          </h2>
          <p className="text-sm text-neutral-500 dark:text-zinc-400 mt-0.5">
            {user?.tagline || 'End-of-day sales overview & catalog control'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-neutral-600 dark:text-zinc-400">
            {formattedToday}
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400 font-semibold bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-full border border-emerald-200 dark:border-emerald-800/60">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            {dbStatus?.isConnected ? 'Synced' : 'Auto-Saved'}
          </span>
        </div>
      </div>

      {/* Catalog Conflict Callout (only shown if duplicates detected) */}
      {duplicateCount > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-300/80 dark:border-amber-800/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <div>
              <p className="font-display font-bold text-sm text-amber-900 dark:text-amber-200">
                {duplicateCount} potential duplicate item{duplicateCount > 1 ? 's' : ''} in your catalog
              </p>
              <p className="text-xs text-amber-800/80 dark:text-amber-300/80">
                Open Products Catalog → Audit & Reconcile to merge conflicts and clean up past reports.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('products')}
            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0"
          >
            Review Conflicts
          </button>
        </div>
      )}

      {/* Main Responsive 12-Col Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT 7 COLS: Hero Card + Quick Navigation */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-3xl p-6 bg-gradient-to-br from-neutral-900 via-zinc-900 to-neutral-950 text-white border border-neutral-800 shadow-lg space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wider uppercase text-rust-300">
                {todayReport ? 'Verified Daily Revenue' : 'Month-to-Date Revenue'}
              </span>
              <span className="text-xs font-semibold px-3 py-1 rounded-full bg-rust-500/20 text-rust-300 border border-rust-500/30">
                {todayReport ? 'Shift Closed' : 'EOD Active'}
              </span>
            </div>

            <div className="text-4xl font-bold tracking-tight tabular-nums">
              {currency}{' '}
              {todayReport ? todayReport.netSales.toLocaleString() : currentMonthRevenue.toLocaleString()}
            </div>

            {todayReport ? (
              <div className="flex items-center gap-2 text-sm text-emerald-400 font-medium">
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {todayReport.reportNumber || 'Z-Report'} logged ({todayReport.totalItemsSold} units sold)
                </span>
              </div>
            ) : (
              <p className="text-sm text-neutral-400">
                Snap a closing Z-report, handwritten slip, or customer bill at store shut.
              </p>
            )}

            <div className="grid grid-cols-3 gap-3 pt-4 border-t border-white/10 text-center">
              <div>
                <span className="text-xs text-neutral-400 uppercase font-medium">Reported</span>
                <p className="text-base font-bold text-white mt-0.5 tabular-nums">{currentMonthReports.length} days</p>
              </div>
              <div className="border-x border-white/10">
                <span className="text-xs text-neutral-400 uppercase font-medium">Units / Qty</span>
                <p className="text-base font-bold text-white mt-0.5 tabular-nums">{currentMonthUnits}</p>
              </div>
              <div>
                <span className="text-xs text-neutral-400 uppercase font-medium">Catalog</span>
                <p className="text-base font-bold text-white mt-0.5 tabular-nums">{products.length} SKUs</p>
              </div>
            </div>
          </div>

          {/* Primary Scan Trigger */}
          <button
            type="button"
            onClick={() => setActiveTab('ai_scan')}
            className="w-full text-left ledger-card hover:border-rust-500/50 rounded-2xl p-4 sm:p-5 flex items-center gap-4 group transition-all"
          >
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-rust-700 to-copper-600 text-white flex items-center justify-center shrink-0 shadow-spray-rust group-hover:scale-105 transition-transform">
              <Camera className="w-6 h-6" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-display font-bold text-sm text-neutral-900 dark:text-zinc-100">
                  Scan Z-Report, Slip or Bill
                </h3>
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-rust-50 dark:bg-rust-950/50 text-rust-700 dark:text-rust-300 border border-rust-200 dark:border-rust-800/50">
                  AI Vision
                </span>
              </div>
              <p className="text-xs text-neutral-500 dark:text-zinc-400 mt-0.5">
                Auto-matches catalog prices, preserves decimal meters & flags mismatches.
              </p>
            </div>
            <ChevronRight className="w-5 h-5 text-neutral-400 group-hover:text-rust-500 transition-colors shrink-0" />
          </button>

          {/* Shortcut Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('daily_journal')}
              className="ledger-card rounded-2xl p-4 text-left hover:border-neutral-400 dark:hover:border-zinc-600 group"
            >
              <div className="flex items-center justify-between">
                <CalendarDays className="w-4 h-4 text-rust-600 dark:text-rust-400" />
                <ArrowUpRight className="w-4 h-4 text-neutral-400 group-hover:text-neutral-700 dark:group-hover:text-white" />
              </div>
              <span className="block font-display font-bold text-sm text-neutral-900 dark:text-zinc-100 mt-2.5">
                Daily Journal
              </span>
              <span className="text-xs text-neutral-500 dark:text-zinc-400">Browse by date</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('monthly_analytics')}
              className="ledger-card rounded-2xl p-4 text-left hover:border-neutral-400 dark:hover:border-zinc-600 group"
            >
              <div className="flex items-center justify-between">
                <BarChart3 className="w-4 h-4 text-rust-600 dark:text-rust-400" />
                <ArrowUpRight className="w-4 h-4 text-neutral-400 group-hover:text-neutral-700 dark:group-hover:text-white" />
              </div>
              <span className="block font-display font-bold text-sm text-neutral-900 dark:text-zinc-100 mt-2.5">
                Analytics & GST
              </span>
              <span className="text-xs text-neutral-500 dark:text-zinc-400">GSTR-1 & Exports</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('b2b_invoices')}
              className="ledger-card rounded-2xl p-4 text-left hover:border-neutral-400 dark:hover:border-zinc-600 group"
            >
              <div className="flex items-center justify-between">
                <FileText className="w-4 h-4 text-rust-600 dark:text-rust-400" />
                <ArrowUpRight className="w-4 h-4 text-neutral-400 group-hover:text-neutral-700 dark:group-hover:text-white" />
              </div>
              <span className="block font-display font-bold text-sm text-neutral-900 dark:text-zinc-100 mt-2.5">
                B2B Invoices
              </span>
              <span className="text-xs text-neutral-500 dark:text-zinc-400">
                {(b2bInvoices || []).length} logged
              </span>
            </button>
          </div>
        </div>

        {/* RIGHT 5 COLS: Recent Z-Reports */}
        <div className="lg:col-span-5 ledger-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-sm text-neutral-900 dark:text-zinc-100">
              Recent Z-Reports
            </h3>
            <button
              type="button"
              onClick={() => setActiveTab('daily_journal')}
              className="text-xs font-semibold text-rust-600 hover:text-rust-700 flex items-center gap-0.5"
            >
              View all <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {zReports.length === 0 ? (
            <div className="py-10 text-center text-xs text-neutral-500 dark:text-zinc-400">
              No Z-reports logged yet. Start by scanning your daily closing slip.
            </div>
          ) : (
            <div className="space-y-2.5">
              {zReports.slice(0, 6).map((report) => (
                <button
                  key={report.id}
                  type="button"
                  onClick={() => {
                    setSelectedJournalDate(report.date);
                    setActiveTab('daily_journal');
                  }}
                  className="w-full text-left flex items-center justify-between p-3.5 rounded-xl bg-neutral-50/90 dark:bg-zinc-900/60 border border-neutral-200/70 dark:border-zinc-800 hover:border-rust-500/40 transition-all"
                >
                  <div className="min-w-0 pr-3">
                    <div className="flex items-center gap-2">
                      <span className="font-display font-bold text-sm text-neutral-900 dark:text-zinc-100">
                        {report.date}
                      </span>
                      <span className="text-xs font-mono text-neutral-500 dark:text-zinc-400 bg-neutral-200/70 dark:bg-zinc-800 px-2 py-0.5 rounded-md">
                        {report.reportNumber || 'Z-Report'}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-zinc-400 mt-1">
                      {roundQty(parseDecimalQty(report.totalItemsSold, 0))} units • {report.items?.length || 0} items
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="font-display font-bold text-sm tabular-nums text-neutral-900 dark:text-zinc-100 block">
                      {currency}{report.netSales?.toLocaleString()}
                    </span>
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                      Verified
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('products')}
            className="w-full py-2.5 px-3 rounded-xl border border-neutral-200 dark:border-zinc-800 text-xs font-semibold text-neutral-700 dark:text-zinc-300 hover:bg-neutral-50 dark:hover:bg-zinc-800/60 flex items-center justify-center gap-2"
          >
            <Package className="w-4 h-4 text-rust-600 dark:text-rust-400" />
            Manage {products.length} Catalog Products
          </button>
        </div>
      </div>
    </div>
  );
};
