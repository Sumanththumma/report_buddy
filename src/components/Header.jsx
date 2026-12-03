import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useApp } from '../context/AppContext';
import {
  Sun,
  Moon,
  Settings,
  LogOut,
  LogIn,
  SlidersHorizontal,
  Palette,
  Camera
} from 'lucide-react';

export const Header = ({ onOpenSettings, onOpenAuth, onOpenPersonalization }) => {
  const { user, isAuthenticated, logout } = useAuth();
  const { isDarkMode, toggleDarkMode, IconComponent } = useTheme();
  const { setActiveTab } = useApp();

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setIsMenuOpen(false);
      }
    };
    if (isMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isMenuOpen]);

  return (
    <header className="px-4 sm:px-6 py-3 sticky top-0 z-40 bg-white/85 dark:bg-zinc-950/85 backdrop-blur-xl border-b border-neutral-200/80 dark:border-zinc-800/80 transition-colors">
      <div className="flex items-center justify-between max-w-7xl mx-auto w-full gap-3">
        {/* Left: Brand / Shop Name */}
        <button
          type="button"
          onClick={onOpenPersonalization}
          className="flex items-center space-x-2.5 text-left shrink-0 group"
          title="Customize Store Identity"
        >
          <div className="w-9 h-9 rounded-xl bg-rust-50 dark:bg-rust-950/60 border border-rust-200 dark:border-rust-800 text-rust-700 dark:text-rust-300 flex items-center justify-center transition-all group-hover:scale-105">
            <IconComponent className="w-4.5 h-4.5" />
          </div>
          <div className="flex flex-col">
            <span className="font-display font-bold text-sm tracking-tight text-neutral-900 dark:text-neutral-100">
              {user?.shop_name || 'RetailKhata'}
            </span>
            <span className="text-xs text-neutral-500 dark:text-zinc-400 font-medium">
              {user?.store_category || 'Retail Store'}
            </span>
          </div>
        </button>

        {/* Right: Quick Scan + Settings Dropdown */}
        <div className="relative shrink-0 flex items-center gap-2" ref={menuRef}>
          <button
            type="button"
            onClick={() => setActiveTab('ai_scan')}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-rust-700 to-copper-600 text-white text-xs font-semibold shadow-spray-rust"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Scan Slip</span>
          </button>

          <button
            type="button"
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-neutral-700 dark:text-zinc-300 hover:text-neutral-950 dark:hover:text-zinc-100 hover:bg-neutral-100 dark:hover:bg-zinc-850 transition-all border border-neutral-200 dark:border-zinc-800"
            aria-label="Settings Menu"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>

          {isMenuOpen && (
            <div className="absolute right-0 top-11 w-60 rounded-2xl p-2 bg-white dark:bg-zinc-900 border border-neutral-200 dark:border-zinc-800 shadow-2xl z-50 text-sm">
              {isAuthenticated && (
                <div className="px-3 py-2 border-b border-neutral-100 dark:border-zinc-800/60 mb-1">
                  <p className="font-semibold text-neutral-900 dark:text-zinc-100 truncate">
                    {user.owner_name || 'Store Manager'}
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-zinc-400 truncate mt-0.5">
                    {user.email}
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={toggleDarkMode}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-neutral-800 dark:text-zinc-200 hover:bg-neutral-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  {isDarkMode ? (
                    <Moon className="w-4 h-4 text-rust-300" />
                  ) : (
                    <Sun className="w-4 h-4 text-amber-600" />
                  )}
                  <span className="font-medium">Dark Appearance</span>
                </div>
                <div className={`w-8 h-4.5 rounded-full p-0.5 transition-colors ${
                  isDarkMode ? 'bg-rust-600' : 'bg-neutral-300'
                }`}>
                  <div className={`w-3.5 h-3.5 rounded-full bg-white shadow-xs transition-transform ${
                    isDarkMode ? 'translate-x-3.5' : 'translate-x-0'
                  }`} />
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenPersonalization();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-neutral-800 dark:text-zinc-200 hover:bg-neutral-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <Palette className="w-4 h-4 text-rust-600 dark:text-rust-400" />
                <span className="font-medium">Branding & Identity</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenSettings();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-neutral-800 dark:text-zinc-200 hover:bg-neutral-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <Settings className="w-4 h-4 text-neutral-500 dark:text-zinc-400" />
                <span className="font-medium">Store & AI Settings</span>
              </button>

              <div className="h-px bg-neutral-100 dark:bg-zinc-800/60 my-1" />

              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    logout();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors font-medium"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    onOpenAuth();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-neutral-900 dark:text-zinc-100 font-semibold hover:bg-neutral-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  <LogIn className="w-4 h-4 text-rust-600 dark:text-rust-400" />
                  <span>Sign In / Create Store</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
