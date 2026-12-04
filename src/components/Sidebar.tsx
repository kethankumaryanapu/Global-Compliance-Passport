'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useAuth, useNotifications } from '@/context/AppContext';
import {
  LayoutDashboard,
  FileText,
  ShieldCheck,
  Share2,
  History,
  Bot,
  Settings,
  Bell,
  LogOut,
  User as UserIcon,
  Check,
  Trash2,
  Building,
  Landmark,
  Sliders,
  Search,
  Award
} from 'lucide-react';
import { useEffect, useState } from 'react';

export default function Sidebar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeTab = searchParams.get('tab') || 'overview';
  const { user, logout } = useAuth();
  const {
    notifications,
    markNotificationAsRead,
    clearAllNotifications,
  } = useNotifications();

  const [notifOpen, setNotifOpen] = useState(false);
  const [backendStatus, setBackendStatus] = useState<'checking' | 'connected' | 'offline'>('checking');
  const [pendingReviewCount, setPendingReviewCount] = useState<number>(0);

  useEffect(() => {
    let active = true;
    const pingHealth = async () => {
      try {
        const res = await fetch('/api/gcp/health', { cache: 'no-store' });
        if (!active) return;
        setBackendStatus(res.ok ? 'connected' : 'offline');
      } catch {
        if (!active) return;
        setBackendStatus('offline');
      }
    };
    pingHealth();
    const timer = setInterval(pingHealth, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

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
  }

  // Navigation options based on User Role
  const getNavLinks = (): NavItem[] => {
    if (!user) return [];

    switch (user.role) {
      case 'STARTUP':
        return [
          { name: 'Dashboard', href: '/startup', icon: LayoutDashboard },
          { name: 'Documents', href: '/startup/documents', icon: FileText },
          { name: 'Verification Status', href: '/startup/verification', icon: ShieldCheck },
          { name: 'Compliance Passport', href: '/startup/passport', icon: Award },
          { name: 'Apply to Institution', href: '/startup/apply', icon: Landmark },
          { name: 'Applications & Sharing', href: '/startup/requests', icon: Share2 },
          { name: 'Compliance Advisor', href: '/startup/advisor', icon: Bot },
          { name: 'Audit Logs', href: '/startup/logs', icon: History },
          { name: 'Notifications', href: '/startup/notifications', icon: Bell },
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

  return (
    <aside className="w-[272px] bg-[#070913]/95 border-r border-indigo-400/15 flex flex-col h-screen sticky top-0 backdrop-blur-xl z-30 shrink-0 shadow-[inset_-1px_0_0_rgba(255,255,255,0.03)]">
      {/* Header / Brand */}
      <div className="h-14 flex items-center px-5 border-b border-indigo-400/15 justify-between shrink-0">
        <Link href={user?.role === 'ADMIN' ? '/admin/dashboard' : '/'} className="flex items-center space-x-2.5">
          <div className="bg-indigo-500/20 p-1.5 rounded-xl border border-indigo-400/35 shadow-[0_0_15px_rgba(99,102,241,0.2)]">
            <ShieldCheck className="h-4 w-4 text-indigo-300" />
          </div>
          <span className="font-bold text-sm tracking-wider uppercase bg-gradient-to-r from-white via-slate-200 to-indigo-300 bg-clip-text text-transparent">
            Compliance Passport
          </span>
        </Link>
      </div>

      {/* Navigation List */}
      <nav className="flex-1 min-h-0 px-3 py-3.5 space-y-1 overflow-y-auto">
        {links.map((link) => {
          const isActive = link.href.includes('?tab=')
            ? pathname === '/institution' && activeTab === link.href.split('?tab=')[1]
            : pathname === link.href ||
              pathname.startsWith(link.href + '/') ||
              (pathname === '/admin' && link.href === '/admin/dashboard');
          const Icon = link.icon;
          return (
            <Link
              key={link.name}
              href={link.href}
              className={`relative flex items-center justify-between px-3.5 py-2 rounded-xl text-[15px] font-medium transition-all ${
                isActive
                  ? 'bg-gradient-to-r from-indigo-500/20 via-indigo-500/10 to-transparent text-white border border-indigo-400/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] before:absolute before:left-0 before:inset-y-1.5 before:w-1 before:rounded-r-full before:bg-indigo-400'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-indigo-500/8 border border-transparent'
              }`}
            >
              <span className="flex items-center space-x-2.5 min-w-0">
                <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-indigo-300' : ''}`} />
                <span className="truncate">{link.name}</span>
              </span>
              {typeof link.badge === 'number' && link.badge > 0 && (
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
            </Link>
          );
        })}
      </nav>

      {/* Footer / User Controls */}
      <div className="p-3 border-t border-indigo-400/15 space-y-2.5 bg-[#05070f]/80 shrink-0">
        {/* Live FastAPI Crypto Core Status Pill */}
        <div
          className={`flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-semibold border backdrop-blur-md ${
            backendStatus === 'connected'
              ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-300'
              : backendStatus === 'offline'
              ? 'bg-rose-500/10 border-rose-400/30 text-rose-300'
              : 'bg-slate-500/10 border-indigo-400/20 text-slate-400'
          }`}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <span
              className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                backendStatus === 'connected'
                  ? 'bg-emerald-400 animate-pulse'
                  : backendStatus === 'offline'
                  ? 'bg-rose-400'
                  : 'bg-slate-400'
              }`}
            />
            <span className="truncate">FastAPI Crypto Core</span>
          </span>
          <span className="font-bold shrink-0 ml-1">
            {backendStatus === 'connected'
              ? 'Connected'
              : backendStatus === 'offline'
              ? 'Offline'
              : '...'}
          </span>
        </div>
        {/* Quick Toggles */}
        <div className="flex items-center justify-between px-1 text-slate-400">
          {/* Notifications Button */}
          <div className="relative">
            <button
              onClick={() => setNotifOpen(!notifOpen)}
              className="p-1.5 hover:text-slate-100 hover:bg-indigo-500/10 rounded-lg relative transition-colors"
              aria-label="View notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-indigo-400 animate-pulse" />
              )}
            </button>

            {/* Notifications Popover */}
            {notifOpen && (
              <div className="absolute bottom-12 left-0 w-80 glass rounded-2xl border border-border shadow-2xl p-4 z-40 max-h-96 overflow-y-auto">
                <div className="flex items-center justify-between border-b border-border/60 pb-2 mb-3">
                  <h4 className="text-sm font-semibold tracking-wider text-muted-foreground uppercase">
                    Alerts ({unreadCount})
                  </h4>
                  {notifications.length > 0 && (
                    <button
                      onClick={clearAllNotifications}
                      className="text-muted-foreground hover:text-destructive p-1 rounded transition-colors"
                      title="Clear all"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {notifications.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-6">
                    No new alerts
                  </p>
                ) : (
                  <div className="space-y-2">
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        onClick={() => markNotificationAsRead(n.id)}
                        className={`p-2.5 rounded-lg text-sm transition-colors cursor-pointer border ${
                          n.read
                            ? 'bg-transparent border-border/40 text-muted-foreground'
                            : 'bg-primary/5 border-primary/20 text-foreground'
                        }`}
                      >
                        <div className="flex justify-between items-start">
                          <span className="font-semibold">{n.title}</span>
                          {!n.read && <Check className="h-3 w-3 text-indigo-400" />}
                        </div>
                        <p className="mt-1 text-[13px] leading-relaxed">{n.message}</p>
                        <span className="mt-1.5 block text-xs text-muted-foreground/60">
                          {new Date(n.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* User Card */}
        {user && (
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
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
