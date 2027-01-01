"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FolderKanban, Hammer, Plus, Sparkles } from "lucide-react";
import { BrandMark } from "./BrandMark";

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();

  // Register PWA Service Worker safely in the browser
  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Ignore registration errors in dev / non-HTTPS contexts
      });
    }
  }, []);

  const isProjectsActive = pathname === "/" || pathname.startsWith("/projets");
  const isNewActive = pathname.startsWith("/nouveau");
  const isAtelierActive = pathname.startsWith("/atelier");

  return (
    <div className="min-h-dvh flex flex-col">
      {/* Top Studio Header */}
      <header className="sticky top-0 z-30 backdrop-blur-md bg-birch-100/85 border-b border-birch-300/80">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3 group">
            <BrandMark className="w-9 h-9 transition-transform duration-200 group-hover:scale-105" />
            <div className="leading-tight">
              <div className="font-display text-lg font-semibold tracking-tight text-ink">
                Atelier<span className="text-cedar">Wood</span>
              </div>
              <div className="text-[11px] uppercase tracking-[0.14em] text-ink-muted font-medium">
                Studio Menuiserie IA
              </div>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1.5 bg-birch-50/90 border border-birch-300/80 rounded-2xl p-1 shadow-sm">
            <Link
              href="/"
              className={`pill-tab ${
                isProjectsActive
                  ? "bg-ink text-birch-50 shadow-sm"
                  : "text-ink-soft hover:bg-birch-200/60"
              }`}
            >
              <FolderKanban className="w-4 h-4" />
              <span>Projets</span>
            </Link>
            <Link
              href="/atelier"
              className={`pill-tab ${
                isAtelierActive
                  ? "bg-ink text-birch-50 shadow-sm"
                  : "text-ink-soft hover:bg-birch-200/60"
              }`}
            >
              <Hammer className="w-4 h-4" />
              <span>Mon Atelier</span>
            </Link>
          </nav>

          {/* Desktop Primary CTA */}
          <div className="hidden md:flex items-center">
            <Link href="/nouveau" className="btn-primary rounded-2xl px-4 py-2.5 text-sm">
              <Sparkles className="w-4 h-4" />
              <span>Nouveau projet</span>
            </Link>
          </div>

          {/* Mobile Quick Atelier Badge */}
          <Link
            href="/atelier"
            className="md:hidden inline-flex items-center gap-1.5 rounded-xl bg-birch-50 border border-birch-300 px-3 py-1.5 text-xs font-semibold text-ink-soft active:scale-95 transition-transform"
          >
            <Hammer className="w-3.5 h-3.5 text-cedar" />
            <span>Atelier</span>
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 pt-6 pb-28 md:pb-12">
        {children}
      </main>

      {/* Mobile Floating Bottom Dock */}
      <nav
        aria-label="Navigation principale"
        className="md:hidden fixed bottom-4 inset-x-4 z-40 mx-auto max-w-sm"
      >
        <div className="bg-ink/95 backdrop-blur-lg text-birch-50 rounded-2xl p-1.5 shadow-dock border border-white/10 grid grid-cols-3 items-center gap-1">
          <Link
            href="/"
            className={`flex flex-col items-center justify-center gap-1 py-2 rounded-xl text-[11px] font-semibold transition-all ${
              isProjectsActive
                ? "bg-white/14 text-birch-50"
                : "text-birch-300/80 hover:text-birch-50"
            }`}
          >
            <FolderKanban className="w-4 h-4" />
            <span>Projets</span>
          </Link>

          <Link
            href="/nouveau"
            className={`flex flex-col items-center justify-center gap-1 py-2 rounded-xl text-[11px] font-semibold transition-all ${
              isNewActive
                ? "bg-cedar text-white shadow-sm ring-2 ring-cedar/40"
                : "bg-cedar text-white hover:bg-cedar-hover"
            }`}
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Nouveau</span>
          </Link>

          <Link
            href="/atelier"
            className={`flex flex-col items-center justify-center gap-1 py-2 rounded-xl text-[11px] font-semibold transition-all ${
              isAtelierActive
                ? "bg-white/14 text-birch-50"
                : "text-birch-300/80 hover:text-birch-50"
            }`}
          >
            <Hammer className="w-4 h-4" />
            <span>Atelier</span>
          </Link>
        </div>
      </nav>
    </div>
  );
}
