import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  LayoutDashboard,
  CalendarDays,
  Camera,
  Package,
  MoreHorizontal,
  BarChart3,
  FileText,
  X
} from 'lucide-react';

export const BottomNav = () => {
  const { activeTab, setActiveTab } = useApp();
  const [isMoreOpen, setIsMoreOpen] = useState(false);

  const navItems = [
    { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
    { id: 'daily_journal', label: 'Journal', icon: CalendarDays },
    { id: 'ai_scan', label: 'Scan', icon: Camera, isCenter: true },
    { id: 'products', label: 'Catalog', icon: Package },
    { id: 'more', label: 'More', icon: MoreHorizontal }
  ];

  const isMoreActive = activeTab === 'monthly_analytics' || activeTab === 'b2b_invoices';

  return (
    <>
      {isMoreOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-2xs"
          onClick={() => setIsMoreOpen(false)}
        >
          <div
            className="fixed bottom-20 right-4 left-4 max-w-md mx-auto bg-white dark:bg-zinc-900 border border-neutral-200 dark:border-zinc-800 rounded-3xl p-3 shadow-2xl space-y-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-3 py-1.5 border-b border-neutral-100 dark:border-zinc-800">
              <span className="font-display font-bold text-sm text-neutral-900 dark:text-zinc-100">More Tools</span>
              <button
                type="button"
                onClick={() => setIsMoreOpen(false)}
                className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setActiveTab('monthly_analytics');
                setIsMoreOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-medium ${
                activeTab === 'monthly_analytics'
                  ? 'bg-rust-50 dark:bg-rust-950/50 text-rust-700 dark:text-rust-300 font-semibold'
                  : 'text-neutral-700 dark:text-zinc-300 hover:bg-neutral-100 dark:hover:bg-zinc-800'
              }`}
            >
              <BarChart3 className="w-4 h-4 text-rust-600 dark:text-rust-400" />
              <span>Analytics & GST Filing</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('b2b_invoices');
                setIsMoreOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-medium ${
                activeTab === 'b2b_invoices'
                  ? 'bg-rust-50 dark:bg-rust-950/50 text-rust-700 dark:text-rust-300 font-semibold'
                  : 'text-neutral-700 dark:text-zinc-300 hover:bg-neutral-100 dark:hover:bg-zinc-800'
              }`}
            >
              <FileText className="w-4 h-4 text-rust-600 dark:text-rust-400" />
              <span>B2B Tax Invoices</span>
            </button>
          </div>
        </div>
      )}

      <div className="fixed bottom-4 left-0 right-0 max-w-md mx-auto px-4 z-40 pointer-events-none">
        <nav className="pointer-events-auto bg-white/95 dark:bg-zinc-900/95 backdrop-blur-2xl border border-neutral-200/80 dark:border-zinc-800/80 rounded-full px-3 py-1.5 shadow-xl flex items-center justify-between transition-colors">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === 'more' ? isMoreActive : activeTab === item.id;

            if (item.isCenter) {
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setIsMoreOpen(false);
                    setActiveTab(item.id);
                  }}
                  className="relative -top-2 flex flex-col items-center group focus:outline-none"
                >
                  <div className={`w-11 h-11 rounded-full flex items-center justify-center shadow-lg transition-all active:scale-95 ${
                    isActive
                      ? 'bg-gradient-to-tr from-rust-700 via-rust-600 to-copper-600 text-white shadow-spray-rust scale-105 ring-2 ring-rust-500/30'
                      : 'bg-neutral-900 text-white dark:bg-zinc-800 dark:text-zinc-200 hover:bg-rust-900'
                  }`}>
                    <Camera className="w-5 h-5 stroke-[2.2]" />
                  </div>
                  <span className={`text-[11px] font-display font-medium tracking-tight mt-0.5 ${
                    isActive ? 'text-rust-600 dark:text-rust-400 font-bold' : 'text-neutral-600 dark:text-zinc-400'
                  }`}>
                    {item.label}
                  </span>
                </button>
              );
            }

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'more') {
                    setIsMoreOpen(prev => !prev);
                  } else {
                    setIsMoreOpen(false);
                    setActiveTab(item.id);
                  }
                }}
                className={`flex flex-col items-center justify-center py-1.5 px-3 rounded-full transition-all duration-200 ${
                  isActive
                    ? 'text-rust-600 dark:text-rust-400 font-semibold'
                    : 'text-neutral-600 dark:text-zinc-400 hover:text-neutral-900 dark:hover:text-zinc-200'
                }`}
              >
                <Icon className={`w-4 h-4 mb-0.5 transition-transform ${
                  isActive ? 'scale-110 stroke-[2.4] text-rust-600 dark:text-rust-400' : 'stroke-[1.8]'
                }`} />
                <span className={`text-[11px] font-display tracking-tight ${
                  isActive ? 'font-bold text-rust-600 dark:text-rust-400' : 'font-medium'
                }`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>
    </>
  );
};
