import React, { useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useApp } from '../context/AppContext';
import { detectCatalogDuplicates } from '../utils/productMatcher';
import {
  LayoutDashboard,
  CalendarDays,
  Camera,
  Package,
  BarChart3,
  FileText,
  Sun,
  Moon,
  Settings,
  Palette,
  LogOut,
  LogIn,
  Sparkles,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';

export const AppShell = ({
  children,
  headerSlot,
  bottomNavSlot,
  onOpenSettings,
  onOpenAuth,
  onOpenPersonalization
}) => {
  const { user, isAuthenticated, logout } = useAuth();
  const { isDarkMode, toggleDarkMode, IconComponent } = useTheme();
  const { activeTab, setActiveTab, products, dbStatus } = useApp();

  const duplicateCount = useMemo(() => detectCatalogDuplicates(products).length, [products]);

  const navItems = [
    { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
    { id: 'daily_journal', label: 'Daily Journal', icon: CalendarDays },
    { id: 'products', label: 'Products Catalog', icon: Package, badge: duplicateCount > 0 ? duplicateCount : null },
    { id: 'monthly_analytics', label: 'Analytics & GST', icon: BarChart3 },
    { id: 'b2b_invoices', label: 'B2B Invoices', icon: FileText }
  ];

  const activeLabelMap = {
    dashboard: { title: 'Store Overview', subtitle: 'Daily revenue, quick capture & recent activity' },
    ai_scan: { title: 'Scan & Verify Studio', subtitle: 'Extract Z-reports, handwritten slips & bills with catalog verification' },
    daily_journal: { title: 'Daily Journal', subtitle: 'Day-by-day sales ledger & itemized breakdown' },
    products: { title: 'Products Catalog', subtitle: 'Authoritative prices, HSN codes, aliases & duplicate cleanup' },
    monthly_analytics: { title: 'Analytics & GST', subtitle: 'Monthly performance, GSTR-1 filing & quarterly reports' },
    b2b_invoices: { title: 'B2B Tax Invoices', subtitle: 'GST invoices, parties directory & payment tracking' }
  };

  const currentMeta = activeLabelMap[activeTab] || activeLabelMap.dashboard;

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Desktop Left Navigation Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white dark:bg-zinc-925 border-r border-neutral-200/90 dark:border-zinc-800/90 z-40">
        {/* Brand Identity */}
        <div className="p-5 border-b border-neutral-200/70 dark:border-zinc-800/80">
          <button
            type="button"
            onClick={onOpenPersonalization}
            className="w-full flex items-center gap-3 text-left group"
            title="Customize Store Identity"
          >
            <div className="w-10 h-10 rounded-xl bg-rust-50 dark:bg-rust-950/70 border border-rust-200/80 dark:border-rust-800/60 text-rust-700 dark:text-rust-300 flex items-center justify-center shrink-0 transition-transform group-hover:scale-105">
              <IconComponent className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-display font-bold text-sm text-neutral-900 dark:text-zinc-100 truncate">
                {user?.shop_name || 'RetailKhata'}
              </p>
              <p className="text-xs text-neutral-500 dark:text-zinc-400 truncate">
                {user?.store_category || 'Retail Store'}
              </p>
            </div>
          </button>

          {/* Primary Scan Action CTA */}
          <button
            type="button"
            onClick={() => setActiveTab('ai_scan')}
            className={`mt-4 w-full py-2.5 px-3.5 rounded-xl font-display font-semibold text-sm flex items-center justify-center gap-2 transition-all shadow-spray-rust ${
              activeTab === 'ai_scan'
                ? 'bg-neutral-900 dark:bg-zinc-100 text-white dark:text-zinc-900 ring-2 ring-rust-500/40'
                : 'bg-gradient-to-r from-rust-700 via-rust-600 to-copper-600 hover:from-rust-600 hover:to-copper-500 text-white'
            }`}
          >
            <Camera className="w-4 h-4" />
            <span>Scan Z-Report / Slip</span>
          </button>
        </div>

        {/* Primary Navigation Links */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map(item => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-rust-50/90 dark:bg-rust-950/50 text-rust-800 dark:text-rust-200 font-semibold border border-rust-200/70 dark:border-rust-800/50'
                    : 'text-neutral-600 dark:text-zinc-400 hover:bg-neutral-100/80 dark:hover:bg-zinc-800/60 hover:text-neutral-900 dark:hover:text-zinc-100 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-rust-600 dark:text-rust-400' : ''}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge && (
                  <span className="px-1.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border border-amber-300/70 dark:border-amber-800/60">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Utility Footer */}
        <div className="p-3 border-t border-neutral-200/70 dark:border-zinc-800/80 space-y-1">
          <div className="px-3 py-1.5 flex items-center justify-between text-xs text-neutral-500 dark:text-zinc-400">
            <span className="flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${dbStatus?.isConnected ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              {dbStatus?.isConnected ? 'Synced' : 'Local Cache'}
            </span>
            <span className="font-mono text-[11px] text-neutral-400 dark:text-zinc-500">
              {products.length} SKUs
            </span>
          </div>

          <button
            type="button"
            onClick={toggleDarkMode}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm text-neutral-700 dark:text-zinc-300 hover:bg-neutral-100 dark:hover:bg-zinc-800/70"
          >
            <span className="flex items-center gap-2.5">
              {isDarkMode ? <Moon className="w-4 h-4 text-rust-300" /> : <Sun className="w-4 h-4 text-amber-600" />}
              <span>{isDarkMode ? 'Dark Mode' : 'Light Mode'}</span>
            </span>
            <span className="text-xs text-neutral-400">{isDarkMode ? 'On' : 'Off'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenPersonalization}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-neutral-700 dark:text-zinc-300 hover:bg-neutral-100 dark:hover:bg-zinc-800/70"
          >
            <Palette className="w-4 h-4 text-rust-600 dark:text-rust-400" />
            <span>Branding & Identity</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-neutral-700 dark:text-zinc-300 hover:bg-neutral-100 dark:hover:bg-zinc-800/70"
          >
            <Settings className="w-4 h-4 text-neutral-500 dark:text-zinc-400" />
            <span>Store & AI Settings</span>
          </button>

          {isAuthenticated ? (
            <button
              type="button"
              onClick={logout}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
            >
              <LogOut className="w-4 h-4" />
              <span className="truncate">Sign Out ({user?.owner_name || 'Owner'})</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-semibold text-neutral-900 dark:text-zinc-100 hover:bg-neutral-100 dark:hover:bg-zinc-800/70"
            >
              <LogIn className="w-4 h-4 text-rust-600" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:pl-64 min-w-0">
        {/* Mobile/Tablet Sticky Top Header */}
        <div className="lg:hidden">{headerSlot}</div>

        {/* Desktop Context Top Bar */}
        <div className="hidden lg:flex items-center justify-between px-8 py-4 border-b border-neutral-200/70 dark:border-zinc-800/80 bg-white/70 dark:bg-zinc-950/70 backdrop-blur-md sticky top-0 z-30">
          <div>
            <h1 className="font-display font-bold text-lg text-neutral-900 dark:text-zinc-100 tracking-tight">
              {currentMeta.title}
            </h1>
            <p className="text-xs text-neutral-500 dark:text-zinc-400 mt-0.5">
              {currentMeta.subtitle}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {duplicateCount > 0 && activeTab !== 'products' && (
              <button
                type="button"
                onClick={() => setActiveTab('products')}
                className="px-3 py-1.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-300/70 dark:border-amber-800/60 text-xs font-semibold flex items-center gap-1.5 hover:bg-amber-100 transition-colors"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                {duplicateCount} Catalog Conflict{duplicateCount > 1 ? 's' : ''}
              </button>
            )}
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 text-xs font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {dbStatus?.isConnected ? 'Database Connected' : 'Offline Cache'}
            </span>
          </div>
        </div>

        <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-5 pb-28 lg:py-7">
          {children}
        </main>

        {/* Mobile/Tablet Floating Bottom Nav */}
        <div className="lg:hidden">{bottomNavSlot}</div>
      </div>
    </div>
  );
};
