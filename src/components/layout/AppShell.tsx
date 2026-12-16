"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  CompassTool,
  Faders,
  FileText,
  GearSix,
  List,
  Scales,
  SquaresFour,
  X,
} from "@phosphor-icons/react";
import { ToastTray } from "@/components/shared/ToastTray";
import { useWorkspace } from "@/lib/storage/store";
import { SettingsModal } from "./SettingsModal";

const NAV_ITEMS = [
  { href: "/", label: "Command Center", icon: SquaresFour },
  { href: "/rfq", label: "RFQ Matrix", icon: FileText },
  { href: "/optimizer", label: "Split Optimizer", icon: Scales },
  { href: "/rules", label: "Incoterms & FX", icon: Faders },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { workspace, syncing, persistenceMode } = useWorkspace();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:border focus:border-[#0369A1] focus:bg-white focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-[#0369A1]"
      >
        Skip to main content
      </a>
      <header className="no-print sticky top-0 z-40 border-b border-[#CBD5E1] bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="btn-nowrap flex items-center gap-2.5 text-slate-900"
            >
              <span className="flex h-8 w-8 items-center justify-center border border-[#0284C7] bg-[#0284C7] text-white">
                <CompassTool size={18} weight="bold" />
              </span>
              <span className="font-heading text-lg font-bold tracking-tight">
                bompilot
              </span>
            </Link>
            <span className="hidden border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 font-mono-num text-xs text-slate-600 lg:inline-block">
              {workspace.bomItems.length} SKUs / {workspace.quotes.length} Quotes
            </span>
          </div>

          <nav aria-label="Primary navigation" className="hidden items-center gap-1 lg:flex">
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`btn-nowrap btn-tactile flex items-center gap-1.5 border px-3 py-1.5 text-sm font-medium ${
                    active
                      ? "border-[#0369A1] bg-[#0369A1] text-white"
                      : "border-transparent text-slate-700 hover:border-[#CBD5E1] hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <Icon size={16} weight={active ? "bold" : "regular"} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <span className="hidden border border-[#CBD5E1] bg-white px-2.5 py-1 font-mono-num text-xs text-slate-700 lg:inline-flex">
              {syncing
                ? "Syncing"
                : persistenceMode === "supabase"
                  ? "DB: Supabase"
                  : "DB: Local"}
            </span>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="btn-nowrap btn-tactile flex items-center gap-1.5 border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:border-[#0284C7] hover:text-[#0284C7]"
            >
              <GearSix size={16} />
              <span className="hidden sm:inline">Settings</span>
            </button>
            <button
              type="button"
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="btn-nowrap border border-[#CBD5E1] bg-white p-1.5 text-slate-800 lg:hidden"
            >
              {mobileMenuOpen ? <X size={20} /> : <List size={20} />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="border-t border-[#CBD5E1] bg-white px-4 py-3 lg:hidden"
          >
            <div className="grid grid-cols-2 gap-2">
              {NAV_ITEMS.map((item) => {
                const active = pathname === item.href;
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`btn-nowrap flex items-center gap-2 border px-3 py-2 text-sm font-medium ${
                      active
                        ? "border-[#0369A1] bg-[#0369A1] text-white"
                        : "border-[#CBD5E1] bg-[#F8FAFC] text-slate-800"
                    }`}
                  >
                    <Icon size={16} weight={active ? "bold" : "regular"} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </nav>
        )}
      </header>

      <main id="main-content" className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-5 sm:px-6">
        {children}
      </main>

      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <ToastTray />
    </div>
  );
}
