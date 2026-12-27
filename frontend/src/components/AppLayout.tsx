import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  FileAudio,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Radio,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { useVoiceGuard } from '@/services/store';
import type { UserAccount } from '@/types/voiceguard';
import { ToastContainer } from './ui';
import { InteractiveBackdrop } from './InteractiveBackdrop';
import { CommandPalette } from './CommandPalette';

interface NavGroup {
  title: string;
  items: Array<{ to: string; label: string; icon: React.ComponentType<{ className?: string }> }>;
}

const ROLE_NAV_GROUPS: Record<UserAccount['role'], NavGroup[]> = {
  'Finance Approver': [
    {
      title: 'Workspace',
      items: [
        { to: '/dashboard', label: 'Home', icon: LayoutDashboard },
        { to: '/monitoring', label: 'Live Check', icon: Radio },
        { to: '/analyze', label: 'Check Audio', icon: FileAudio },
      ],
    },
    {
      title: 'Approvals',
      items: [
        { to: '/transactions', label: 'Transfers', icon: Lock },
        { to: '/incidents', label: 'History', icon: ShieldAlert },
      ],
    },
  ],
  'Security Analyst': [
    {
      title: 'Monitor',
      items: [
        { to: '/dashboard', label: 'Home', icon: LayoutDashboard },
        { to: '/monitoring', label: 'Live Check', icon: Radio },
        { to: '/analyze', label: 'Check Audio', icon: FileAudio },
      ],
    },
    {
      title: 'Investigate',
      items: [
        { to: '/incidents', label: 'Incidents', icon: ShieldAlert },
        { to: '/analytics', label: 'Benchmarks', icon: BarChart3 },
        { to: '/transactions', label: 'Transfers', icon: Lock },
      ],
    },
  ],
  Administrator: [
    {
      title: 'Monitor',
      items: [
        { to: '/dashboard', label: 'Home', icon: LayoutDashboard },
        { to: '/monitoring', label: 'Live Check', icon: Radio },
        { to: '/analyze', label: 'Check Audio', icon: FileAudio },
      ],
    },
    {
      title: 'Protect',
      items: [
        { to: '/transactions', label: 'Transfers', icon: Lock },
        { to: '/incidents', label: 'Incidents', icon: ShieldAlert },
        { to: '/speakers', label: 'Speakers', icon: Users },
      ],
    },
    {
      title: 'System',
      items: [
        { to: '/analytics', label: 'Analytics', icon: BarChart3 },
        { to: '/settings', label: 'Settings', icon: Settings },
      ],
    },
  ],
};

export function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user, login, logout, health, incidents, transactions, privacy, toasts, dismissToast } = useVoiceGuard();
  const navigate = useNavigate();

  const currentRole: UserAccount['role'] = user?.role ?? 'Finance Approver';
  const navGroups = ROLE_NAV_GROUPS[currentRole];
  const openIncidents = incidents.filter((i) => i.status !== 'RESOLVED').length;
  const pausedTx = transactions.filter((t) => t.status === 'PAUSED').length;

  const handleRoleSwitch = (nextRole: UserAccount['role']) => {
    login(
      user?.email || `${nextRole.toLowerCase().replace(/\s+/g, '.')}@voiceguard.demo`,
      nextRole === 'Administrator' ? 'Platform Admin' : nextRole,
      nextRole
    );
  };

  const handleSignOut = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-[#09090B] bg-radial-glow bg-grid-pattern text-neutral-100 flex relative">
      <InteractiveBackdrop />
      <CommandPalette />

      {/* Mobile backdrop */}
      {sidebarOpen ? (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      ) : null}

      {/* Sidebar — simplified & categorized by role */}
      <aside
        className={cn(
          'fixed lg:sticky top-0 left-0 z-40 h-screen w-60 shrink-0 border-r border-[#232327]/80 bg-[#09090B]/88 backdrop-blur-md flex flex-col transition-transform duration-200',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        {/* Brand */}
        <div className="h-14 px-5 flex items-center justify-between border-b border-[#232327]">
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="h-8 w-8 rounded-lg bg-[#9F1239]/18 border border-[#9F1239]/35 flex items-center justify-center">
              <Shield className="h-4 w-4 text-[#F4F4F5]" />
            </div>
            <div className="leading-tight">
              <p className="font-bold text-sm tracking-tight text-[#F4F4F5]">VoiceGuard</p>
              <p className="text-[10px] font-medium uppercase tracking-widest text-neutral-500">
                Security Center
              </p>
            </div>
          </Link>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-neutral-400 hover:text-white cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Grouped role-based navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {navGroups.map((group) => (
            <div key={group.title}>
              <p className="px-3 mb-1.5 text-[10px] font-mono uppercase tracking-[0.18em] text-neutral-500">
                {group.title}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const count =
                    item.to === '/incidents'
                      ? openIncidents
                      : item.to === '/transactions'
                        ? pausedTx
                        : 0;

                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={() => setSidebarOpen(false)}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                          isActive
                            ? 'bg-[#9F1239]/18 text-[#F4F4F5] border border-[#9F1239]/30'
                            : 'text-neutral-400 hover:text-neutral-100 hover:bg-white/[0.04] border border-transparent'
                        )
                      }
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {count > 0 ? (
                        <span className="text-[11px] font-mono text-neutral-500">
                          {count}
                        </span>
                      ) : null}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Compact role view switcher + status footer */}
        <div className="p-3 border-t border-[#232327] space-y-3">
          <div>
            <label className="block px-1 mb-1 text-[10px] font-mono uppercase tracking-wider text-neutral-500">
              View as role
            </label>
            <select
              value={currentRole}
              onChange={(e) => handleRoleSwitch(e.target.value as UserAccount['role'])}
              className="w-full rounded-lg border border-[#2A2A30] bg-[#131316] px-2.5 py-1.5 text-xs text-neutral-200 focus:border-[#9F1239]/50 focus:outline-none cursor-pointer"
            >
              <option value="Finance Approver">Finance Approver</option>
              <option value="Security Analyst">Security Analyst</option>
              <option value="Administrator">Administrator</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full shrink-0',
                  health.reachable ? 'bg-emerald-400' : 'bg-amber-400'
                )}
              />
              <span className="text-[11px] text-neutral-400 truncate">
                {health.reachable ? 'Live backend' : 'Simulation mode'}
              </span>
            </div>
            {user ? (
              <button
                onClick={handleSignOut}
                className="p-1.5 rounded-lg text-neutral-500 hover:text-rose-300 hover:bg-white/[0.04] transition-colors cursor-pointer"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </div>
      </aside>

      {/* Main area */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-20 h-14 border-b border-[#232327]/80 bg-[#09090B]/75 backdrop-blur-md px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-neutral-300 hover:bg-neutral-800/70 cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="hidden sm:flex items-center gap-2 text-xs text-neutral-400">
              <Activity className="h-3.5 w-3.5 text-neutral-500" />
              <span>{privacy.transient_audio_only ? 'Transient audio — not retained' : 'Retention notice active'}</span>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs text-neutral-400">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event('vg:open-command-palette'))}
              className="hidden sm:inline-flex items-center gap-2 rounded-lg border border-[#2A2A30] bg-[#131316]/80 hover:border-white/35 px-2.5 py-1 text-[11px] text-neutral-400 hover:text-neutral-200 transition-colors cursor-pointer"
            >
              <Search className="h-3 w-3" />
              <span>Quick jump</span>
              <kbd className="font-mono text-[10px] text-neutral-500 ml-1">Ctrl K</kbd>
            </button>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 px-4 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
