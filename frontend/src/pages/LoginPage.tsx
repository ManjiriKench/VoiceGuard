import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Lock, Mail, Shield, ShieldAlert, Settings2, User, UserCheck } from 'lucide-react';
import { Button } from '@/components/ui';
import { InteractiveBackdrop } from '@/components/InteractiveBackdrop';
import { SpotlightCard } from '@/components/SpotlightCard';
import { useVoiceGuard } from '@/services/store';
import type { UserAccount } from '@/types/voiceguard';

const DEMO_LOGINS: Array<{
  role: UserAccount['role'];
  email: string;
  name: string;
  password: string;
  summary: string;
  pages: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    role: 'User',
    email: 'user@voiceguard.demo',
    name: 'Standard User',
    password: 'user123',
    summary: 'Normal person / employee who receives calls and approves transfers.',
    pages: 'Home · Live Check · Check Audio · My Transfers · History',
    icon: User,
  },
  {
    role: 'Security Analyst',
    email: 'analyst@voiceguard.demo',
    name: 'Security Analyst',
    password: 'analyst123',
    summary: 'Reviews flagged calls, escalations, and detection benchmarks.',
    pages: 'Home · Incidents · Benchmarks · Live Check · Check Audio · Transfers',
    icon: ShieldAlert,
  },
  {
    role: 'Administrator',
    email: 'admin@voiceguard.demo',
    name: 'Platform Admin',
    password: 'admin123',
    summary: 'Manages enrolled speakers, privacy rules, and backend settings.',
    pages: 'Full access including Speakers & Settings',
    icon: Settings2,
  },
];

export function LoginPage() {
  const [email, setEmail] = useState('user@voiceguard.demo');
  const [password, setPassword] = useState('user123');
  const [role, setRole] = useState<UserAccount['role']>('User');
  const { login, health } = useVoiceGuard();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const matched = DEMO_LOGINS.find((r) => r.role === role);
    if (await login(email, password, matched?.name, role)) navigate('/dashboard');
  };

  const quickLogin = async (item: (typeof DEMO_LOGINS)[number]) => {
    setEmail(item.email);
    setPassword(item.password);
    setRole(item.role);
    if (await login(item.email, item.password, item.name, item.role)) navigate('/dashboard');
  };

  return (
    <div className="min-h-screen bg-[#09090B] flex flex-col items-center justify-center p-6 relative">
      <InteractiveBackdrop />
      <div className="relative z-10 w-full max-w-4xl">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs text-neutral-400 hover:text-neutral-200 transition-colors mb-6"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to VoiceGuard overview
        </Link>

        <div className="grid md:grid-cols-12 gap-6 items-start">
          {/* Standard Login Form */}
          <SpotlightCard mono className="md:col-span-5 p-6 border-[#2A2A30]">
            <div className="flex items-center gap-3 mb-6">
              <div className="h-10 w-10 rounded-lg bg-[#9F1239]/18 border border-[#9F1239]/35 flex items-center justify-center">
                <Shield className="h-5 w-5 text-[#FAFAFA]" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-[#F4F4F5] tracking-tight">Sign in to VoiceGuard</h1>
                <p className="text-xs text-neutral-400">Each account sees only its own view</p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1.5">Email</label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-lg border border-neutral-700/80 bg-neutral-900/90 pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-[#BE123C]/60 focus:outline-none"
                    placeholder="name@company.com"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1.5">Password</label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-lg border border-neutral-700/80 bg-neutral-900/90 pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-[#BE123C]/60 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1.5">Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserAccount['role'])}
                  className="w-full rounded-lg border border-neutral-700/80 bg-neutral-900/90 px-3 py-2.5 text-sm text-white focus:border-[#BE123C]/60 focus:outline-none"
                >
                  <option value="User">User</option>
                  <option value="Security Analyst">Security Analyst</option>
                  <option value="Administrator">Administrator</option>
                </select>
              </div>

              <Button type="submit" size="lg" className="w-full mt-2">
                <UserCheck className="h-4 w-4" />
                Sign in as {role}
              </Button>
            </form>

            <p className="mt-5 text-[11px] text-neutral-500 leading-relaxed">
              {health.reachable
                ? 'Connected to the backend: your role comes from the account you sign in with.'
                : 'Demo mode: click any role card on the right to enter that view directly.'}
            </p>
          </SpotlightCard>

          {/* 3 One-Click Demo Logins */}
          <div className="md:col-span-7 space-y-3">
            <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-neutral-500 px-1">
              3 Demo Accounts · Click to enter
            </p>
            {DEMO_LOGINS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.role}
                  type="button"
                  onClick={() => quickLogin(item)}
                  className="w-full text-left cursor-pointer group"
                >
                  <SpotlightCard mono className="p-5 border-[#26262B] group-hover:border-white/35">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div className="h-10 w-10 rounded-lg bg-white/[0.06] border border-white/15 flex items-center justify-center shrink-0">
                          <Icon className="h-4 w-4 text-white" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <h2 className="text-sm font-semibold text-white">{item.role}</h2>
                            <span className="text-[11px] font-mono text-neutral-500">{item.email}</span>
                          </div>
                          <p className="mt-1 text-xs text-neutral-400">{item.summary}</p>
                          <p className="mt-2 text-[11px] font-mono text-neutral-500">{item.pages}</p>
                        </div>
                      </div>
                      <span className="text-xs font-medium text-neutral-300 group-hover:text-white whitespace-nowrap shrink-0 mt-1">
                        Enter →
                      </span>
                    </div>
                  </SpotlightCard>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
