'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useAuth, useNotifications } from '@/context/AppContext';
import {
  LayoutDashboard,
  FileText,
  ShieldCheck,
  History,
  Bot,
  Settings,
  Bell,
  LogOut,
  Building,
  Landmark,
  Sliders,
  Search,
  Award,
  PanelLeftClose,
  PanelLeftOpen
} from 'lucide-react';
import { useEffect, useState } from 'react';
import BrandLogo from '@/components/BrandLogo';

export default function Sidebar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeTab = searchParams.get('tab') || 'dashboard';
  const { user, logout } = useAuth();
  const { notifications } = useNotifications();

  const [pendingReviewCount, setPendingReviewCount] = useState<number>(0);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem('gcp_sidebar_collapsed') === 'true') {
        setCollapsed(true);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('gcp_sidebar_collapsed', String(next));
      } catch {
        // Ignore storage access errors
      }
      return next;
    });
  };

  useEffect(() => {
    if (user?.role !== 'ADMIN') {
      setPendingReviewCount(0);
      return;
    }

    let active = true;
    const loadPendingCount = async () => {
      try {
        const res = await fetch('/api/admin/stats', { cache: 'no-store' });
        if (!res.ok || !active) return;
        const data = await res.json();
        const pendingDocs = Number(data?.stats?.pendingVerification ?? 0);
        if (active) {
          setPendingReviewCount(pendingDocs);
        }
      } catch {
        // Ignore transient polling failures
      }
    };

    loadPendingCount();
    const handleRefresh = () => {
      loadPendingCount();
    };
    window.addEventListener('gcp-admin-data-updated', handleRefresh);
    const timer = setInterval(loadPendingCount, 20000);
    return () => {
      active = false;
      window.removeEventListener('gcp-admin-data-updated', handleRefresh);
      clearInterval(timer);
    };
  }, [user?.role, pathname]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  interface NavItem {
    name: string;
    href: string;
    icon: any;
    badge?: number;
    hasDot?: boolean;
  }

  // Navigation options based on User Role
  const getNavLinks = (): NavItem[] => {
    if (!user) return [];

    switch (user.role) {
      case 'STARTUP':
        return [
          { name: 'Dashboard', href: '/startup', icon: LayoutDashboard },
          { name: 'Documents', href: '/startup/documents', icon: FileText },
          { name: 'Compliance Passport', href: '/startup/passport', icon: Award },
          { name: 'Institutions', href: '/startup/apply', icon: Landmark },
          { name: 'Compliance Advisor', href: '/startup/advisor', icon: Bot },
          { name: 'Audit Logs', href: '/startup/logs', icon: History },
          {
            name: 'Notifications',
            href: '/startup/notifications',
            icon: Bell,
            hasDot: unreadCount > 0,
          },
          { name: 'Company Profile', href: '/startup/profile', icon: Building },
          { name: 'Settings', href: '/startup/settings', icon: Settings },
        ];
      case 'ADMIN':
        return [
          { name: 'Dashboard', href: '/admin/dashboard', icon: LayoutDashboard },
          {
            name: 'Verify Startups',
            href: '/admin/verify',
            icon: ShieldCheck,
            badge: pendingReviewCount,
          },
          { name: 'Compliance Passports', href: '/admin/passports', icon: Award },
          { name: 'Registered Startups', href: '/admin/startups', icon: Building },
          { name: 'Audit & Crypto Logs', href: '/admin/logs', icon: History },
        ];
      case 'INSTITUTION':
        return [
          { name: 'Applications Received', href: '/institution?tab=dashboard', icon: LayoutDashboard },
          { name: 'Search Startups', href: '/institution?tab=search', icon: Search },
          { name: 'Request History', href: '/institution?tab=requests', icon: History },
          { name: 'Shared Passports', href: '/institution?tab=passports', icon: ShieldCheck },
          { name: 'Analytics', href: '/institution?tab=analytics', icon: Sliders },
          { name: 'Settings', href: '/institution?tab=settings', icon: Settings },
        ];
      default:
        return [];
    }
  };

  const links = getNavLinks();

  // Select at most one active nav item (exact match or longest subpath match; root /startup matches exact only)
  const activeHref = (() => {
    if (pathname === '/institution') {
      const matched = links.find(
        (l) => l.href.includes('?tab=') && l.href.split('?tab=')[1] === activeTab
      );
      return matched?.href || null;
    }
    if (pathname === '/admin') {
      return '/admin/dashboard';
    }
    const exact = links.find((l) => !l.href.includes('?tab=') && pathname === l.href);
    if (exact) return exact.href;

    const prefixMatches = links
      .filter(
        (l) =>
          !l.href.includes('?tab=') &&
          l.href !== '/startup' &&
          pathname.startsWith(l.href + '/')
      )
      .sort((a, b) => b.href.length - a.href.length);
    return prefixMatches[0]?.href || null;
  })();

  const dashboardHref =
    user?.role === 'ADMIN'
      ? '/admin/dashboard'
      : user?.role === 'INSTITUTION'
      ? '/institution?tab=dashboard'
      : user?.role === 'STARTUP'
      ? '/startup'
      : '/';

  return (
    <aside
      className={`${
        collapsed ? 'w-[78px]' : 'w-[272px]'
      } bg-[#070913]/95 border-r border-indigo-400/15 flex flex-col h-screen sticky top-0 backdrop-blur-xl z-30 shrink-0 transition-[width] duration-200 shadow-[inset_-1px_0_0_rgba(255,255,255,0.03)]`}
    >
      {/* Header / Brand */}
      <div
        className={`h-14 flex items-center border-b border-indigo-400/15 shrink-0 ${
          collapsed ? 'px-2 justify-center gap-1' : 'px-5 justify-between'
        }`}
      >
        {collapsed ? (
          <Link
            href={dashboardHref}
            title="Go to Dashboard"
            aria-label="Go to Dashboard"
            className="shrink-0 flex items-center justify-center rounded-lg p-1 hover:bg-indigo-500/10 transition-colors"
          >
            <img
              src="/logo.png"
              alt="GCP Logo"
              className="h-7 w-7 rounded-lg object-contain mix-blend-lighten"
            />
          </Link>
        ) : (
          <BrandLogo href={dashboardHref} size="md" />
        )}
        <button
          type="button"
          onClick={toggleCollapsed}
          title={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-indigo-500/10 transition-colors shrink-0"
        >
          {collapsed ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </button>
      </div>

      {/* Navigation List */}
      <nav
        className={`flex-1 min-h-0 py-3.5 space-y-1 overflow-y-auto ${
          collapsed ? 'px-2' : 'px-3'
        }`}
      >
        {links.map((link) => {
          const isActive = link.href === activeHref;
          const Icon = link.icon;
          const hasBadge = typeof link.badge === 'number' && link.badge > 0;
          return (
            <Link
              key={link.name}
              href={link.href}
              title={link.name}
              aria-label={link.name}
              className={`relative flex items-center rounded-xl text-[15px] font-medium transition-all ${
                collapsed ? 'justify-center px-2 py-2.5' : 'justify-between px-3.5 py-2'
              } ${
                isActive
                  ? 'bg-gradient-to-r from-indigo-500/20 via-indigo-500/10 to-transparent text-white border border-indigo-400/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] before:absolute before:left-0 before:inset-y-1.5 before:w-1 before:rounded-r-full before:bg-indigo-400'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-indigo-500/8 border border-transparent'
              }`}
            >
              {collapsed ? (
                <>
                  <Icon className={`h-5 w-5 shrink-0 ${isActive ? 'text-indigo-300' : ''}`} />
                  {hasBadge && (
                    <span
                      title={`${link.badge} document(s) awaiting Step 2 review`}
                      className={`absolute top-0.5 right-1.5 px-1 min-w-[18px] h-[18px] flex items-center justify-center rounded-full text-[10px] font-extrabold border ${
                        isActive
                          ? 'bg-amber-400 text-slate-950 border-amber-300'
                          : 'bg-amber-500/20 text-amber-300 border-amber-400/50'
                      }`}
                    >
                      {link.badge}
                    </span>
                  )}
                  {!hasBadge && link.hasDot && (
                    <span
                      title={`${unreadCount} unread notification(s)`}
                      aria-label={`${unreadCount} unread notifications`}
                      className="absolute top-1.5 right-2.5 h-2.5 w-2.5 rounded-full bg-indigo-400 ring-2 ring-[#070913] shadow-[0_0_8px_rgba(129,140,248,0.85)] animate-pulse"
                    />
                  )}
                </>
              ) : (
                <>
                  <span className="flex items-center space-x-2.5 min-w-0">
                    <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-indigo-300' : ''}`} />
                    <span className="truncate">{link.name}</span>
                  </span>
                  {hasBadge && (
                    <span
                      title={`${link.badge} document(s) awaiting Step 2 review`}
                      className={`ml-2 px-2 py-0.5 rounded-full text-xs font-extrabold border shrink-0 ${
                        isActive
                          ? 'bg-amber-400 text-slate-950 border-amber-300'
                          : 'bg-amber-500/15 text-amber-300 border-amber-400/45'
                      }`}
                    >
                      {link.badge}
                    </span>
                  )}
                  {!hasBadge && link.hasDot && (
                    <span
                      title={`${unreadCount} unread notification(s)`}
                      aria-label={`${unreadCount} unread notifications`}
                      className="ml-2 h-2.5 w-2.5 rounded-full bg-indigo-400 shadow-[0_0_8px_rgba(129,140,248,0.85)] animate-pulse shrink-0"
                    />
                  )}
                </>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Footer / User Controls */}
      <div
        className={`border-t border-indigo-400/15 bg-[#05070f]/80 shrink-0 ${
          collapsed ? 'p-2' : 'p-3'
        }`}
      >
        {/* User Card */}
        {user &&
          (collapsed ? (
            <div className="flex flex-col items-center space-y-2 p-2 bg-[#0c1122]/80 rounded-2xl border border-indigo-400/15">
              <div
                title={`${user.name} (${user.role})`}
                className="h-8 w-8 rounded-xl bg-indigo-500/20 border border-indigo-400/35 flex items-center justify-center text-indigo-300 text-sm font-bold uppercase shrink-0"
              >
                {user.name.charAt(0)}
              </div>
              <button
                onClick={logout}
                className="p-1.5 hover:text-rose-400 rounded-lg text-slate-400 hover:bg-rose-500/10 transition-colors shrink-0"
                title="Logout"
                aria-label="Logout"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center space-x-2.5 p-2 bg-[#0c1122]/80 rounded-2xl border border-indigo-400/15">
              <div className="h-8 w-8 rounded-xl bg-indigo-500/20 border border-indigo-400/35 flex items-center justify-center text-indigo-300 text-sm font-bold uppercase shrink-0">
                {user.name.charAt(0)}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-100 truncate">{user.name}</p>
                <p className="text-xs text-indigo-300/80 truncate uppercase tracking-wider font-semibold">
                  {user.role}
                </p>
              </div>
              <button
                onClick={logout}
                className="p-1.5 hover:text-rose-400 rounded-lg text-slate-400 hover:bg-rose-500/10 transition-colors shrink-0"
                title="Logout"
                aria-label="Logout"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
      </div>
    </aside>
  );
}
