import React, { useState } from 'react';
import {
  Sun,
  Moon,
  Menu,
  X,
  Plus,
  Download,
  UserCheck,
  LogIn,
} from 'lucide-react';
import { AppUser, BusinessDivision } from '../types';

export type NavTab =
  | 'dashboard'
  | 'analytics'
  | 'water_weekly'
  | 'water_daily_special'
  | 'water_billing'
  | 'electricity_postpaid'
  | 'electricity_prepaid'
  | 'meter_registry'
  | 'google_sheets';

export type SensorySubTab =
  | 'bookings'
  | 'pos_inventory'
  | 'guides'
  | 'analytics'
  | 'calendar';
export type EbikeSubTab =
  | 'bookings'
  | 'packages'
  | 'guides'
  | 'analytics'
  | 'calendar';

interface NavbarProps {
  activeDivision: BusinessDivision;
  onDivisionChange: (div: BusinessDivision) => void;
  activeUtilityTab: NavTab;
  onUtilityTabChange: (tab: NavTab) => void;
  activeSensoryTab: SensorySubTab;
  onSensoryTabChange: (tab: SensorySubTab) => void;
  activeEbikeTab: EbikeSubTab;
  onEbikeTabChange: (tab: EbikeSubTab) => void;
  onPrimaryAction: () => void;
  onExportExcel: () => void;
  isDark: boolean;
  onToggleDark: () => void;
  currentUser: AppUser | null;
  hasGoogleToken: boolean;
  onNavbarGoogleSignIn: () => void;
  isSigningInGoogle?: boolean;
  meterCount?: number;
}

const DIVISION_LINKS: { id: BusinessDivision; label: string }[] = [
  { id: 'utility', label: 'Utility' },
  { id: 'sensory_garden', label: 'Sensory Garden' },
  { id: 'limuru_ebikes', label: 'Limuru E-Bikes' },
  { id: 'combined_analytics', label: 'Analytics' },
];

export const Navbar: React.FC<NavbarProps> = ({
  activeDivision,
  onDivisionChange,
  activeUtilityTab,
  onUtilityTabChange,
  activeSensoryTab,
  onSensoryTabChange,
  activeEbikeTab,
  onEbikeTabChange,
  onPrimaryAction,
  onExportExcel,
  isDark,
  onToggleDark,
  currentUser,
  hasGoogleToken,
  onNavbarGoogleSignIn,
  isSigningInGoogle = false,
  meterCount = 18,
}) => {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const primaryCtaLabel =
    activeDivision === 'utility'
      ? 'Log Reading'
      : activeDivision === 'sensory_garden'
        ? 'Register Client'
        : activeDivision === 'limuru_ebikes'
          ? 'New Ride'
          : 'Export Report';

  const utilityTabs: { id: NavTab; label: string }[] = [
    { id: 'dashboard', label: 'Overview' },
    { id: 'analytics', label: 'Analytics' },
    { id: 'water_weekly', label: 'Weekly Water' },
    { id: 'water_daily_special', label: 'Daily Water (TTA/WRA)' },
    { id: 'water_billing', label: 'Water Billing' },
    { id: 'electricity_postpaid', label: 'Postpaid Power' },
    { id: 'electricity_prepaid', label: 'Prepaid Tokens' },
    { id: 'meter_registry', label: `${meterCount}-Meter Registry` },
    { id: 'google_sheets', label: 'Google Sheets Sync' },
  ];

  const sensoryTabs: { id: SensorySubTab; label: string }[] = [
    { id: 'bookings', label: 'Client Check-In & Tours' },
    { id: 'pos_inventory', label: 'POS & Product Inventory' },
    { id: 'guides', label: 'Guide Sales (Sun–Sat)' },
    { id: 'analytics', label: 'Analytics' },
    { id: 'calendar', label: 'Google Calendar Sync' },
  ];

  const ebikeTabs: { id: EbikeSubTab; label: string }[] = [
    { id: 'bookings', label: 'Ride Bookings & Check-In' },
    { id: 'packages', label: 'Trail Packages' },
    { id: 'guides', label: 'Guide Sales (Sun–Fri)' },
    { id: 'analytics', label: 'Analytics' },
    { id: 'calendar', label: 'Google Calendar Sync' },
  ];

  const handleSelectDivision = (div: BusinessDivision) => {
    onDivisionChange(div);
    setIsMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 transition-colors w-full">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Strict 3-Zone Top Bar */}
        <div className="flex items-center justify-between gap-4 sm:gap-8 h-16">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => handleSelectDivision('sensory_garden')}
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Gathoni Park Hub
          </button>

          {/* Zone 2: Clean Single-Line Division Links */}
          <nav
            aria-label="Primary divisions"
            className="hidden md:flex items-center gap-6 lg:gap-8 text-sm font-medium text-slate-600 dark:text-slate-400"
          >
            {DIVISION_LINKS.map((item) => {
              const isActive = activeDivision === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectDivision(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'text-emerald-700 dark:text-emerald-400 font-semibold border-b-2 border-emerald-600 dark:border-emerald-400'
                      : 'hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Google Account Link + Theme + Primary CTA */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={onNavbarGoogleSignIn}
              disabled={isSigningInGoogle}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title={
                currentUser
                  ? `Signed in as ${currentUser.email || currentUser.displayName}${hasGoogleToken ? ' (Calendar & Sheets Active)' : ' (Click to refresh Google token)'}`
                  : 'Sign in with Sensory Garden Google Account'
              }
            >
              {currentUser ? (
                <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <LogIn className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              )}
              <span className="max-w-[130px] truncate">
                {isSigningInGoogle
                  ? 'Connecting...'
                  : currentUser
                    ? hasGoogleToken
                      ? currentUser.displayName?.split(' ')[0] || 'Google Active'
                      : 'Reconnect Google'
                    : 'Sign in'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleDark}
              className="p-2 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
              aria-label="Toggle theme"
              title="Toggle theme"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-600" />
              )}
            </button>

            <button
              type="button"
              onClick={onPrimaryAction}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>{primaryCtaLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="inline-flex md:hidden p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors shrink-0 cursor-pointer"
              aria-label="Toggle menu"
            >
              {isMobileMenuOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Division Drawer */}
        {isMobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 dark:border-slate-800 py-3 space-y-2">
            <div className="grid grid-cols-2 gap-1.5">
              {DIVISION_LINKS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectDivision(item.id)}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg text-left whitespace-nowrap ${
                    activeDivision === item.id
                      ? 'bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                onNavbarGoogleSignIn();
                setIsMobileMenuOpen(false);
              }}
              className="w-full flex items-center justify-center gap-2 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>
                {currentUser
                  ? `Google: ${currentUser.email || currentUser.displayName}`
                  : 'Sign in with Google Account'}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Contextual Sub-Workspace Navigation Strip */}
      {activeDivision !== 'combined_analytics' && (
        <div className="border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/80 dark:bg-slate-900/60">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 overflow-x-auto no-scrollbar py-1.5">
            <div className="flex items-center gap-1">
              {activeDivision === 'utility' &&
                utilityTabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onUtilityTabChange(t.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      activeUtilityTab === t.id
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}

              {activeDivision === 'sensory_garden' &&
                sensoryTabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSensoryTabChange(t.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      activeSensoryTab === t.id
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}

              {activeDivision === 'limuru_ebikes' &&
                ebikeTabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onEbikeTabChange(t.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      activeEbikeTab === t.id
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
            </div>

            {activeDivision === 'utility' && (
              <button
                type="button"
                onClick={onExportExcel}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export .xlsx</span>
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
