import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart3,
  CornerDownLeft,
  FileAudio,
  LayoutDashboard,
  Lock,
  Radio,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { useVoiceGuard } from '@/services/store';
import { cn } from '@/utils/cn';

interface CommandItem {
  id: string;
  label: string;
  group: 'Navigate' | 'Actions';
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const navigate = useNavigate();
  const { resetDemoData } = useVoiceGuard();

  const items: CommandItem[] = useMemo(
    () => [
      { id: 'dash', label: 'Dashboard — Security Center', group: 'Navigate', icon: LayoutDashboard, run: () => navigate('/dashboard') },
      { id: 'mon', label: 'Live Monitoring', group: 'Navigate', icon: Radio, run: () => navigate('/monitoring') },
      { id: 'ana', label: 'Audio Analysis (Upload)', group: 'Navigate', icon: FileAudio, run: () => navigate('/analyze') },
      { id: 'tx', label: 'Transactions — ₹15L CFO Hold', group: 'Navigate', icon: Lock, run: () => navigate('/transactions') },
      { id: 'inc', label: 'Incidents & Audit Log', group: 'Navigate', icon: ShieldAlert, run: () => navigate('/incidents') },
      { id: 'spk', label: 'Speaker Profiles', group: 'Navigate', icon: Users, run: () => navigate('/speakers') },
      { id: 'anl', label: 'Analytics & Benchmarks', group: 'Navigate', icon: BarChart3, run: () => navigate('/analytics') },
      { id: 'set', label: 'Settings & Privacy', group: 'Navigate', icon: Settings, run: () => navigate('/settings') },
      { id: 'reset', label: 'Reset Demo Dataset', group: 'Actions', icon: RotateCcw, run: () => resetDemoData() },
    ],
    [navigate, resetDemoData]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => item.label.toLowerCase().includes(q));
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
        setQuery('');
      } else if (e.key === 'Escape' && open) {
        setOpen(false);
      } else if (open && e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
      } else if (open && e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
      } else if (open && e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].run();
        setOpen(false);
      }
    };

    const onTrigger = () => {
      setOpen(true);
      setQuery('');
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('vg:open-command-palette', onTrigger);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('vg:open-command-palette', onTrigger);
    };
  }, [open, filtered, activeIndex]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[16vh] px-4 bg-black/65 backdrop-blur-xs"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-[#2E2E35] bg-[#131316] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[#232327] px-4 py-3">
          <Search className="h-4 w-4 text-neutral-400 shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a page or run an action…"
            className="w-full bg-transparent text-sm text-[#F4F4F5] placeholder:text-neutral-500 focus:outline-none"
          />
          <kbd className="rounded border border-[#2E2E35] bg-[#1C1C20] px-1.5 py-0.5 text-[10px] font-mono text-neutral-400">
            ESC
          </kbd>
        </div>

        <div className="max-h-72 overflow-y-auto p-2 space-y-0.5">
          {filtered.length === 0 ? (
            <p className="py-6 text-center text-xs text-neutral-500">No matching commands.</p>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    item.run();
                    setOpen(false);
                  }}
                  className={cn(
                    'w-full flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors cursor-pointer',
                    active ? 'bg-[#9F1239]/18 text-[#F4F4F5]' : 'text-neutral-300 hover:bg-white/[0.04]'
                  )}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {active ? <CornerDownLeft className="h-3.5 w-3.5 shrink-0 opacity-80" /> : null}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
