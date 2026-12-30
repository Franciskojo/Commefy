"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { swal } from "@/components/ui/sweet-alert";
import {
  LayoutDashboard,
  Package,
  ShoppingBag,
  Users,
  Settings,
  CreditCard,
  Globe,
  Sparkles,
  ExternalLink,
  LogOut,
  Menu,
  X,
  Store,
  ScrollText,
  ShieldCheck,
  Loader2,
} from "lucide-react";

interface AdminNavProps {
  tenantSlug: string;
  tenantName: string;
  logoUrl?: string;
  storefrontUrl: string;
  staffName: string;
  staffRole: string;
}

export function AdminNav({
  tenantSlug,
  tenantName,
  logoUrl,
  storefrontUrl,
  staffName,
  staffRole,
}: AdminNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  const handleLogoutSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formEl = e.currentTarget;
    const confirmed = await swal.confirm({
      title: "Sign Out?",
      text: "Are you sure you want to sign out of your merchant dashboard?",
      confirmText: "Yes, Sign Out",
      danger: true,
    });
    if (confirmed) {
      formEl.submit();
    }
  };

  const navLinks = [
    { href: `/admin/${tenantSlug}`, label: "Overview", icon: LayoutDashboard, exact: true },
    { href: `/admin/${tenantSlug}/products`, label: "Products", icon: Package },
    { href: `/admin/${tenantSlug}/orders`, label: "Orders", icon: ShoppingBag },
    { href: `/admin/${tenantSlug}/staff`, label: "Staff", icon: Users },
    { href: `/admin/${tenantSlug}/settings`, label: "Store Settings", icon: Settings },
    { href: `/admin/${tenantSlug}/payments`, label: "Payment Gateway", icon: CreditCard },
    { href: `/admin/${tenantSlug}/domains`, label: "Custom Domain", icon: Globe },
    { href: `/admin/${tenantSlug}/billing`, label: "Subscription", icon: Sparkles },
    { href: `/admin/${tenantSlug}/audit`, label: "Audit Trail", icon: ScrollText },
    { href: `/admin/${tenantSlug}/security`, label: "Security & MFA", icon: ShieldCheck },
  ];

  const renderNavLinks = (onNavigate?: () => void) => (
    <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
      {navLinks.map((link) => {
        const Icon = link.icon;
        const isCurrent = link.exact
          ? pathname === link.href
          : pathname.startsWith(link.href);
        const isLoading = pendingHref === link.href && !isCurrent;
        const isActive = pendingHref ? isLoading : isCurrent;

        return (
          <Link
            key={link.href}
            href={link.href}
            onClick={() => {
              if (!isCurrent) setPendingHref(link.href);
              onNavigate?.();
            }}
            className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
              isActive
                ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/30"
                : "text-slate-300 hover:bg-slate-800 hover:text-white"
            }`}
          >
            <Icon className={`w-4 h-4 ${isActive ? "text-white" : "text-slate-400"}`} />
            <span className="flex-1 truncate">{link.label}</span>
            {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-white/90 shrink-0" />}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <>
      {/* Mobile Top App Bar */}
      <div className="lg:hidden sticky top-0 z-40 h-14 bg-slate-900 border-b border-slate-800 px-4 flex items-center justify-between text-white">
        <Link href={`/admin/${tenantSlug}`} className="flex items-center gap-2.5 min-w-0">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoUrl}
              alt={tenantName}
              className="w-8 h-8 rounded-lg bg-white/95 p-1 object-contain shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center font-bold text-sm shrink-0">
              <Store className="w-4 h-4 text-white" />
            </div>
          )}
          <div className="min-w-0">
            <h2 className="text-sm font-bold truncate text-white leading-tight">{tenantName}</h2>
            <span className="text-[10px] uppercase font-mono text-indigo-400 tracking-wider">
              Merchant Admin
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-2">
          <a
            href={storefrontUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 text-xs flex items-center gap-1"
            title="Open Storefront"
          >
            <ExternalLink className="w-4 h-4" />
          </a>

          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="p-2 text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
          >
            {mobileOpen ? <X className="w-5 h-5 text-indigo-400" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer Dropdown */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-x-0 top-14 bottom-0 z-50 bg-slate-950/95 backdrop-blur-xl border-t border-slate-800 flex flex-col p-4 pb-[max(1rem,env(safe-area-inset-bottom))] animate-in slide-in-from-top-2 duration-200">
          <div className="flex-1 overflow-y-auto">
            {renderNavLinks(() => setMobileOpen(false))}
          </div>

          {/* User & Sign Out Footer */}
          <div className="pt-4 border-t border-slate-800 flex items-center justify-between mt-auto">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">{staffName}</p>
              <p className="text-xs text-indigo-400 capitalize">{staffRole.replace("_", " ")}</p>
            </div>
            <form action="/auth/logout" method="POST" onSubmit={handleLogoutSubmit}>
              <button
                type="submit"
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-semibold text-rose-400 hover:bg-rose-950/40 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex w-64 bg-slate-900 text-slate-300 flex-col shrink-0 border-r border-slate-800 h-screen sticky top-0">
        {/* Brand */}
        <div className="p-6 border-b border-slate-800">
          <Link href={`/admin/${tenantSlug}`} className="flex items-center gap-3 min-w-0">
            {logoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoUrl}
                alt={tenantName}
                className="w-9 h-9 rounded-lg bg-white/95 p-1 object-contain shrink-0"
              />
            )}
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-white tracking-tight truncate">{tenantName}</h2>
              <span className="text-xs font-semibold uppercase tracking-wider text-indigo-400 mt-0.5 block">
                Store Dashboard
              </span>
            </div>
          </Link>

          <a
            href={storefrontUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 flex items-center justify-between px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs font-medium text-slate-300 transition-colors"
          >
            <span>View Storefront</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {/* Links */}
        {renderNavLinks()}

        {/* User Status Footer */}
        <div className="p-4 border-t border-slate-800 flex items-center justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">{staffName}</p>
            <p className="text-[11px] text-slate-400 capitalize">{staffRole.replace("_", " ")}</p>
          </div>
          <form action="/auth/logout" method="POST" onSubmit={handleLogoutSubmit}>
            <button
              type="submit"
              className="p-2 text-slate-400 hover:text-rose-400 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </form>
        </div>
      </aside>
    </>
  );
}
