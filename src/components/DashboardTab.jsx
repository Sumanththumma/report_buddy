import React from 'react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { 
  TrendingUp, 
  Receipt, 
  Package, 
  Camera, 
  CalendarDays, 
  BarChart3, 
  CheckCircle2, 
  Clock, 
  ChevronRight,
  ArrowUpRight,
  Sparkles,
  FileText
} from 'lucide-react';

export const DashboardTab = ({ onOpenPersonalization }) => {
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
  const { theme } = useTheme();

  const todayStr = new Date().toISOString().split('T')[0];
  const todayReport = zReports.find(r => r.date === todayStr);

  // Month calculation
  const currentMonthStr = todayStr.substring(0, 7);
  const currentMonthReports = zReports.filter(r => r.date.startsWith(currentMonthStr));
  const currentMonthRevenue = currentMonthReports.reduce((acc, r) => acc + (r.netSales || 0), 0);
  const currentMonthUnits = currentMonthReports.reduce((acc, r) => acc + (r.totalItemsSold || 0), 0);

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
    <div className="space-y-4 pb-24 animate-fade-in">
      {/* Personalized Greeting */}
      <div className="flex items-center justify-between px-1 pt-1">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-display font-bold text-lg tracking-tight text-neutral-900 dark:text-neutral-100">
              {getGreeting()}
            </h2>
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse-subtle" />
          </div>
          <p className="text-[11px] text-neutral-500 dark:text-zinc-400 font-medium tracking-tight mt-0.5">
            {user?.tagline || 'End-of-day sales overview & reporting'}
          </p>
        </div>

        <div className="text-right">
          <span className="text-[11px] font-semibold text-neutral-600 dark:text-zinc-400 block">
            {formattedToday}
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800/60 mt-0.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            {dbStatus?.cloud ? 'Cloud Connected' : 'Auto-Saved'}
          </span>
        </div>
      </div>

      {/* Hero Financial Metric Card */}
      <div className="rounded-2xl p-5 bg-gradient-to-br from-neutral-900 via-zinc-900 to-neutral-950 text-white border border-neutral-800 shadow-md relative overflow-hidden">
        <div className="relative z-10 space-y-3">
          <div className="flex items-center justify-between text-xs text-neutral-400">
            <span className="text-[11px] font-semibold tracking-wider uppercase text-rust-300">
              {todayReport ? "Verified Daily Revenue" : "Month-to-Date Revenue"}
            </span>
            <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-rust-500/20 text-rust-300 border border-rust-500/30">
              {todayReport ? 'Shift Closed' : 'EOD Active'}
            </span>
          </div>

          <div className="flex items-baseline space-x-1">
            <span className="text-3xl sm:text-4xl font-bold tracking-tight text-white tabular-nums">
              {shopProfile.currency} {
                todayReport 
                  ? todayReport.netSales.toLocaleString() 
                  : currentMonthRevenue.toLocaleString()
              }
            </span>
          </div>

          {todayReport ? (
            <div className="flex items-center gap-1.5 text-xs text-emerald-400 font-medium">
              <CheckCircle2 className="w-4 h-4" />
              <span>{todayReport.reportNumber || 'Z-Report'} logged ({todayReport.totalItemsSold} units sold)</span>
            </div>
          ) : (
            <p className="text-xs text-neutral-400 font-medium">
              Snap photo of closing Z-Report at store shut.
            </p>
          )}

          {/* Key Metric Highlights */}
          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-white/10 text-center">
            <div className="py-1">
              <span className="text-[10px] text-neutral-400 uppercase font-semibold">Reported</span>
              <p className="text-sm font-bold text-white mt-0.5 tabular-nums">{currentMonthReports.length} days</p>
            </div>
            <div className="py-1 border-x border-white/10">
              <span className="text-[10px] text-neutral-400 uppercase font-semibold">Units Sold</span>
              <p className="text-sm font-bold text-white mt-0.5 tabular-nums">{currentMonthUnits}</p>
            </div>
            <div className="py-1">
              <span className="text-[10px] text-neutral-400 uppercase font-semibold">Catalog</span>
              <p className="text-sm font-bold text-white mt-0.5 tabular-nums">{products.length} prods</p>
            </div>
          </div>
        </div>
      </div>

      {/* Main EOD Scanner Trigger Card */}
      <div 
        onClick={() => setActiveTab('ai_scan')}
        className="cursor-pointer bg-white dark:bg-zinc-900 border border-neutral-200/80 dark:border-zinc-800/80 hover:border-rust-500/40 dark:hover:border-rust-500/40 rounded-2xl p-4 transition-all duration-200 shadow-xs hover:shadow-md group"
      >
        <div className="flex items-center space-x-3.5">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rust-700 to-copper-600 text-white flex items-center justify-center shrink-0 shadow-spray-rust group-hover:scale-105 transition-transform">
            <Camera className="w-5 h-5 stroke-[2]" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-display font-bold text-xs tracking-tight text-neutral-900 dark:text-neutral-100">
                Scan Daily Z-Report
              </h3>
              <span className="text-[9px] font-mono font-semibold px-1.5 py-0.2 rounded bg-rust-500/10 dark:bg-rust-950/50 text-rust-700 dark:text-rust-300 border border-rust-500/25">
                AI Vision
              </span>
            </div>
            <p className="text-[11px] text-neutral-500 dark:text-zinc-400 truncate mt-0.5">
              Auto-extract items, quantities, and HSN codes from paper bill
            </p>
          </div>
          <ChevronRight className="w-4 h-4 text-neutral-400 dark:text-zinc-500 group-hover:text-rust-500 group-hover:translate-x-0.5 transition-all" />
        </div>
      </div>

      {/* Navigation Shortcuts */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          onClick={() => setActiveTab('daily_journal')}
          className="p-3.5 rounded-2xl bg-white dark:bg-zinc-900 border border-neutral-200/80 dark:border-zinc-800/80 hover:border-neutral-400 dark:hover:border-zinc-600 transition-all text-left shadow-2xs group"
        >
          <div className="flex items-center justify-between">
            <CalendarDays className="w-4 h-4 text-neutral-700 dark:text-zinc-300" />
            <ArrowUpRight className="w-3.5 h-3.5 text-neutral-400 group-hover:text-neutral-700 dark:group-hover:text-white transition-colors" />
          </div>
          <span className="block font-display font-bold text-xs text-neutral-900 dark:text-neutral-100 mt-2">
            Daily Journal
          </span>
          <span className="text-[10px] text-neutral-600 dark:text-zinc-400">
            Browse by date
          </span>
        </button>

        <button
          onClick={() => setActiveTab('monthly_analytics')}
          className="p-3.5 rounded-2xl bg-white dark:bg-zinc-900 border border-neutral-200/80 dark:border-zinc-800/80 hover:border-neutral-400 dark:hover:border-zinc-600 transition-all text-left shadow-2xs group"
        >
          <div className="flex items-center justify-between">
            <BarChart3 className="w-4 h-4 text-neutral-700 dark:text-zinc-300" />
            <ArrowUpRight className="w-3.5 h-3.5 text-neutral-400 group-hover:text-neutral-700 dark:group-hover:text-white transition-colors" />
          </div>
          <span className="block font-display font-bold text-xs text-neutral-900 dark:text-neutral-100 mt-2">
            Monthly Report
          </span>
          <span className="text-[10px] text-neutral-600 dark:text-zinc-400">
            Analytics & Tax
          </span>
        </button>

        <button
          onClick={() => setActiveTab('b2b_invoices')}
          className="col-span-2 p-3.5 rounded-2xl bg-white dark:bg-zinc-900 border border-neutral-200/80 dark:border-zinc-800/80 hover:border-rust-500/40 dark:hover:border-rust-500/40 transition-all text-left shadow-2xs group flex items-center justify-between"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-rust-50 dark:bg-rust-950/60 border border-rust-200 dark:border-rust-800/60 text-rust-600 dark:text-rust-400 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <span className="block font-display font-bold text-xs text-neutral-900 dark:text-neutral-100">
                B2B GST Tax Invoices
              </span>
              <span className="text-[10px] text-neutral-600 dark:text-zinc-400">
                {(b2bInvoices || []).length} invoice{(b2bInvoices || []).length === 1 ? '' : 's'} • Create, Print/PDF &amp; Sync GSTR-1 Table 4
              </span>
            </div>
          </div>
          <ArrowUpRight className="w-4 h-4 text-neutral-400 group-hover:text-rust-600 dark:group-hover:text-rust-400 transition-colors shrink-0" />
        </button>
      </div>

      {/* Recent Activity Section */}
      <div className="bg-white dark:bg-zinc-900 rounded-3xl p-4 border border-neutral-200/80 dark:border-zinc-800/80 shadow-2xs space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-xs text-neutral-900 dark:text-neutral-100 tracking-tight">
            Recent Z-Reports
          </h3>
          <button 
            onClick={() => setActiveTab('daily_journal')}
            className="text-[11px] font-medium text-neutral-500 hover:text-neutral-900 dark:text-zinc-400 dark:hover:text-zinc-100 flex items-center"
          >
            View all
            <ChevronRight className="w-3 h-3 ml-0.5" />
          </button>
        </div>

        <div className="space-y-2">
          {zReports.slice(0, 3).map((report) => (
            <div 
              key={report.id}
              onClick={() => {
                setSelectedJournalDate(report.date);
                setActiveTab('daily_journal');
              }}
              className="cursor-pointer flex items-center justify-between p-3 rounded-2xl bg-neutral-50 dark:bg-zinc-850/60 border border-neutral-100 dark:border-zinc-800/60 hover:bg-neutral-100/70 dark:hover:bg-zinc-800 transition-all"
            >
              <div className="min-w-0 flex-1 pr-2">
                <div className="flex items-center space-x-1.5">
                  <span className="font-display font-semibold text-xs text-neutral-900 dark:text-neutral-100">
                    {report.date}
                  </span>
                  <span className="text-[9px] font-mono text-neutral-500 dark:text-zinc-400 bg-neutral-200/60 dark:bg-zinc-800 px-1.5 py-0.2 rounded">
                    {report.reportNumber || 'Z-Report'}
                  </span>
                </div>
                <p className="text-[10px] text-neutral-600 dark:text-zinc-400 mt-0.5">
                  {report.totalItemsSold} items • Closed {report.closingTime || '21:30'}
                </p>
              </div>

              <div className="text-right shrink-0">
                <span className="font-display font-extrabold text-xs text-neutral-900 dark:text-neutral-100 block">
                  {shopProfile.currency}{report.netSales?.toLocaleString()}
                </span>
                <span className="text-[9px] text-emerald-600 dark:text-emerald-400 font-medium">
                  Verified
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
