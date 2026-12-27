import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Lock, Mail, Shield, UserCheck } from 'lucide-react';
import { Button } from '@/components/ui';
import { InteractiveBackdrop } from '@/components/InteractiveBackdrop';
import { SpotlightCard } from '@/components/SpotlightCard';
import { useVoiceGuard } from '@/services/store';
import type { UserAccount } from '@/types/voiceguard';

const DEMO_ROLES: Array<{ label: string; email: string; name: string; role: UserAccount['role']; desc: string }> = [
  {
    label: 'Finance Approver',
    email: 'finance.approver@voiceguard.demo',
    name: 'Finance Approver',
    role: 'Finance Approver',
    desc: 'Monitors calls, reviews ₹15L approval holds, records verification.',
  },
  {
    label: 'Security Analyst',
    email: 'security.analyst@voiceguard.demo',
    name: 'Security Analyst',
    role: 'Security Analyst',
    desc: 'Triages incidents, escalations, and policy thresholds.',
  },
  {
    label: 'Administrator',
    email: 'admin@voiceguard.demo',
    name: 'Platform Admin',
    role: 'Administrator',
    desc: 'Configures endpoints, privacy defaults, and speaker profiles.',
  },
];

export function LoginPage() {
  const [email, setEmail] = useState('finance.approver@voiceguard.demo');
  const [password, setPassword] = useState('••••••••••••');
  const [role, setRole] = useState<UserAccount['role']>('Finance Approver');
  const { login, health } = useVoiceGuard();
  const navigate = useNavigate();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const matched = DEMO_ROLES.find((r) => r.email === email);
    login(email, matched?.name, role);
    navigate('/dashboard');
  };

  return (
    <div className="min-h-screen bg-[#09090B] bg-radial-glow bg-grid-pattern flex flex-col items-center justify-center p-6 relative">
      <InteractiveBackdrop />
      <div className="relative z-10 w-full max-w-md">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs text-neutral-400 hover:text-neutral-200 transition-colors mb-6"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to VoiceGuard overview
        </Link>

        <SpotlightCard tilt className="p-7 border-[#2A2A30]">
          <div className="flex items-center gap-3 mb-6">
            <div className="h-10 w-10 rounded-lg bg-[#9F1239]/18 border border-[#9F1239]/35 flex items-center justify-center">
              <Shield className="h-5 w-5 text-[#F4F4F5]" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#F4F4F5] tracking-tight">VoiceGuard Security Center</h1>
              <p className="text-xs text-neutral-400">Protected prototype sign-in</p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5">Work Email</label>
              <div className="relative">
                <Mail className="h-4 w-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-neutral-700/80 bg-neutral-900/90 pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-neutral-300/70 focus:outline-none focus:ring-2 focus:ring-neutral-200/20"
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
                  className="w-full rounded-lg border border-neutral-700/80 bg-neutral-900/90 pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-neutral-300/70 focus:outline-none focus:ring-2 focus:ring-neutral-200/20"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5">Access Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserAccount['role'])}
                className="w-full rounded-lg border border-neutral-700/80 bg-neutral-900/90 px-3 py-2.5 text-sm text-white focus:border-neutral-300/70 focus:outline-none focus:ring-2 focus:ring-neutral-200/20"
              >
                <option value="Finance Approver">Finance Approver</option>
                <option value="Security Analyst">Security Analyst</option>
                <option value="Administrator">Administrator</option>
              </select>
            </div>

            <Button type="submit" size="lg" className="w-full mt-2">
              <UserCheck className="h-4 w-4" />
              Enter Security Center
            </Button>
          </form>

          <div className="mt-6 pt-5 border-t border-neutral-800/80">
            <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-400 mb-2.5">
              Quick Demo Personas
            </p>
            <div className="space-y-2">
              {DEMO_ROLES.map((item) => (
                <button
                  key={item.role}
                  type="button"
                  onClick={() => {
                    setEmail(item.email);
                    setRole(item.role);
                  }}
                  className="w-full text-left rounded-lg border border-neutral-800 bg-neutral-900/60 hover:border-neutral-200/35 hover:bg-neutral-800/60 px-3 py-2 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-neutral-200">{item.label}</span>
                    <span className="text-[10px] font-mono text-neutral-300">{item.name}</span>
                  </div>
                  <p className="text-[11px] text-neutral-400 mt-0.5">{item.desc}</p>
                </button>
              ))}
            </div>
          </div>

          <p className="mt-5 text-[11px] text-center text-neutral-500 leading-relaxed">
            {health.reachable
              ? 'Connected to live backend — real auth endpoint POST /api/auth/login will be wired next.'
              : 'Simulation Mode: local prototype session only. Server-side JWT/auth enforcement activates once connected to the backend.'}
          </p>
        </SpotlightCard>
      </div>
    </div>
  );
}
