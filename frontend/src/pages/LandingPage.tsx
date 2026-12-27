import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  FileAudio,
  Fingerprint,
  Lock,
  Radio,
  Shield,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { Button } from '@/components/ui';
import { InteractiveBackdrop } from '@/components/InteractiveBackdrop';
import { MagneticWrap, SpotlightCard } from '@/components/SpotlightCard';
import { AcousticReticle } from '@/components/AcousticReticle';
import { ParticleFieldHero } from '@/components/ParticleFieldHero';
import { VoiceCompareMesh } from '@/components/VoiceCompareMesh';
import { ScrollProgressBar, ScrollReveal, useScrollProgress } from '@/components/ScrollReveal';
import { cn } from '@/utils/cn';

const FIVE_QUESTIONS = [
  {
    icon: Activity,
    title: 'Is it real?',
    question: 'Does the voice sound AI-generated?',
    desc: 'Checks live or uploaded speech for signs of cloning without guessing on noisy audio.',
  },
  {
    icon: Fingerprint,
    title: 'Who is calling?',
    question: 'Does it match the real person?',
    desc: 'Optionally compares the caller against a saved, consented voice sample.',
  },
  {
    icon: ShieldAlert,
    title: 'How risky is it?',
    question: 'Should you be careful right now?',
    desc: 'Combines voice clues with the requested action into a simple 0–100 risk score.',
  },
  {
    icon: Lock,
    title: 'Pause first',
    question: 'What should you do before paying?',
    desc: 'Stops risky money transfers until you verify the person through a trusted channel.',
  },
  {
    icon: UserCheck,
    title: 'Keep a record',
    question: 'Can your team review it later?',
    desc: 'Saves a clean incident summary and timeline without storing private voice audio.',
  },
];

const STORY_STEPS = [
  {
    num: '01',
    label: 'Incoming Call',
    title: 'Someone claiming to be your CFO asks for ₹15 lakh',
    detail: 'They sound urgent and ask for an off-cycle vendor transfer right away.',
    metric: '₹15,00,000',
    hot: false,
  },
  {
    num: '02',
    label: 'Voice Check',
    title: 'VoiceGuard flags unusual speech patterns',
    detail: 'Short audio windows are checked live in memory while raw audio is never saved.',
    metric: 'SCORE · 0.84',
    hot: true,
  },
  {
    num: '03',
    label: 'Transfer Paused',
    title: 'Payment approval is held for safety',
    detail: 'Because the call looks suspicious and the amount is high, you must verify outside the call first.',
    metric: 'PAUSED',
    hot: true,
  },
  {
    num: '04',
    label: 'Saved Summary',
    title: 'An audit record is logged automatically',
    detail: 'Timestamps, checks, and your decision stay in History so the team can review it anytime.',
    metric: 'INC-2026-041',
    hot: false,
  },
];

export function LandingPage() {
  const [scrollY, setScrollY] = useState(0);
  const { ref: storyRef, progress: storyProgress } = useScrollProgress();

  useEffect(() => {
    const onScroll = () => setScrollY(window.scrollY);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const heroShift = Math.min(scrollY * 0.14, 52);
  const reticleShift = Math.min(scrollY * 0.08, 32);
  const activeStepIdx = Math.min(
    STORY_STEPS.length - 1,
    Math.floor(storyProgress * STORY_STEPS.length * 1.15)
  );

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 relative">
      <InteractiveBackdrop />

      {/* Top Navbar */}
      <header className="sticky top-0 z-20 border-b border-[#232327]/80 bg-[#09090B]/75 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-white/[0.06] border border-white/20 flex items-center justify-center">
              <Shield className="h-5 w-5 text-white" />
            </div>
            <div>
              <span className="font-bold text-base tracking-tight text-white">VoiceGuard</span>
              <span className="hidden sm:inline ml-2 text-[10px] font-mono uppercase tracking-widest text-zinc-500">
                Security Platform
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link to="/login" className="text-sm text-zinc-400 hover:text-white transition-colors px-3 py-1.5">
              Sign in
            </Link>
            <Link to="/dashboard">
              <Button size="sm">
                Open App
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
        <ScrollProgressBar />
      </header>

      {/* Previous Two-Column Hero Layout (preserved exactly) */}
      <section className="relative z-10 max-w-7xl mx-auto px-6 pt-16 pb-20 lg:pt-24 lg:pb-24">
        <div className="grid lg:grid-cols-12 gap-12 items-center">
          <div
            className="lg:col-span-7 will-change-transform"
            style={{ transform: `translate3d(0, ${-heroShift}px, 0)` }}
          >
            <p className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-[0.18em] text-zinc-400 mb-5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#9F1239]" />
              Voice Safety &amp; Fraud Prevention
            </p>

            <h1 className="text-4xl sm:text-5xl lg:text-[3.5rem] font-bold tracking-tight text-white leading-[1.12]">
              Stop voice cloning attacks{' '}
              <span className="relative inline-block text-zinc-300">
                before money moves.
                <svg
                  viewBox="0 0 380 18"
                  fill="none"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className="absolute -bottom-2 left-0 w-full h-3.5 pointer-events-none"
                >
                  <path
                    d="M3 12.5C68 5.5 142 3.2 214 6.4C274 9.1 326 11.2 377 6.8"
                    stroke="#BE123C"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    className="vg-calligraphy-stroke"
                    style={{ opacity: 0.85 }}
                  />
                  <path
                    d="M44 15.2C116 11.4 198 10.6 296 13.4"
                    stroke="#9F1239"
                    strokeWidth="1.15"
                    strokeLinecap="round"
                    className="vg-calligraphy-stroke"
                    style={{ opacity: 0.55 }}
                  />
                </svg>
              </span>
            </h1>

            <p className="mt-6 text-base text-zinc-400 max-w-xl leading-relaxed">
              VoiceGuard checks suspicious phone calls in real time, warns you if a voice may be cloned, pauses risky
              payments until you double-check, and keeps a simple record — without saving private audio.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <MagneticWrap>
                <Link to="/monitoring">
                  <Button size="lg">
                    <Radio className="h-4 w-4" />
                    Check a Live Call
                  </Button>
                </Link>
              </MagneticWrap>
              <MagneticWrap strength={0.14}>
                <Link to="/analyze">
                  <Button variant="secondary" size="lg">
                    <FileAudio className="h-4 w-4" />
                    Upload Audio File
                  </Button>
                </Link>
              </MagneticWrap>
            </div>
          </div>

          {/* Original Right-Hand ₹15,00,000 CFO Scenario Card */}
          <div
            className="lg:col-span-5 will-change-transform"
            style={{ transform: `translate3d(0, ${reticleShift}px, 0)` }}
          >
            <SpotlightCard mono tilt className="p-6 border-[#2A2A30] bg-[#111113]/92">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <p className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#BE123C] animate-pulse" />
                    Flagged Call · VG-0128
                  </p>
                  <h2 className="text-base font-semibold text-white mt-0.5">
                    Claimed CFO · ₹15,00,000 Transfer
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-widest text-rose-300/90">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#BE123C]" />
                  Paused
                </span>
              </div>

              <div className="py-1 flex justify-center">
                <AcousticReticle mono />
              </div>

              <div className="mt-4 grid grid-cols-3 divide-x divide-[#232327] border-y border-[#232327] py-3 text-center">
                <div className="px-2">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">AI Clue</p>
                  <p className="mt-0.5 text-sm font-mono font-semibold text-rose-300/90">0.84</p>
                </div>
                <div className="px-2">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">Match</p>
                  <p className="mt-0.5 text-sm font-mono font-semibold text-zinc-400">N/A</p>
                </div>
                <div className="px-2">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">Risk</p>
                  <p className="mt-0.5 text-sm font-mono font-semibold text-white">HIGH</p>
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-[#9F1239]/35 bg-[#9F1239]/10 p-3.5 flex items-start gap-3">
                <Lock className="h-4 w-4 text-rose-300/90 shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed">
                  <p className="font-semibold text-zinc-100">Payment paused until verified</p>
                  <p className="text-zinc-400 mt-0.5">
                    Call the CFO back on their saved number before approving this transfer.
                  </p>
                </div>
              </div>

              <p className="mt-3 text-[10px] text-center text-zinc-500">
                Example scenario — move cursor over the dial or click to pulse.
              </p>
            </SpotlightCard>
          </div>
        </div>
      </section>

      {/* Scroll-Driven 4-Step Story Timeline (with live 3D particle sphere tucked inside sticky card) */}
      <section ref={storyRef} className="relative z-10 max-w-7xl mx-auto px-6 py-20 border-t border-[#232327]">
        <ScrollReveal>
          <div className="max-w-2xl mb-14">
            <p className="inline-flex items-center gap-2.5 text-xs font-mono uppercase tracking-widest text-zinc-500">
              <span className="h-[1.5px] w-5 bg-[#BE123C]/80 inline-block" />
              How It Works
            </p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-white">
              From suspicious call to safe decision in four simple steps
            </h2>
          </div>
        </ScrollReveal>

        <div className="grid lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-7 relative pl-9">
            <div className="absolute left-[11px] top-2 bottom-2 w-px bg-zinc-800" />
            <div
              className="absolute left-[11px] top-2 w-[2px] -ml-[0.5px] bg-[#9F1239] transition-[height] duration-150 ease-out"
              style={{ height: `${Math.max(4, Math.min(100, storyProgress * 108))}%` }}
            />

            <div className="space-y-8">
              {STORY_STEPS.map((step, idx) => {
                const reached = idx <= activeStepIdx;
                return (
                  <div
                    key={step.num}
                    className={cn(
                      'relative transition-all duration-500',
                      reached ? 'opacity-100 translate-x-0' : 'opacity-35 translate-x-1'
                    )}
                  >
                    <span
                      className={cn(
                        'absolute -left-9 top-1 h-6 w-6 rounded-full border text-[10px] font-mono flex items-center justify-center transition-all duration-300',
                        reached
                          ? step.hot
                            ? 'border-[#9F1239] bg-[#9F1239]/20 text-zinc-100'
                            : 'border-white/70 bg-white/10 text-white'
                          : 'border-zinc-700 bg-[#09090B] text-zinc-500'
                      )}
                    >
                      {step.num}
                    </span>

                    <p className="text-[11px] font-mono uppercase tracking-wider text-zinc-500">
                      {step.label}
                    </p>
                    <h3 className="mt-1 text-lg font-semibold text-white">{step.title}</h3>
                    <p className="mt-1.5 text-sm text-zinc-400 leading-relaxed max-w-xl">
                      {step.detail}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Sticky live preview with interactive 3D particle sphere */}
          <div className="lg:col-span-5 lg:sticky lg:top-24">
            <SpotlightCard mono className="p-5">
              <div className="flex items-center justify-between border-b border-[#232327] pb-3 mb-3">
                <span className="text-[11px] font-mono uppercase tracking-widest text-zinc-500">
                  Step {STORY_STEPS[activeStepIdx].num} / 04
                </span>
                <span
                  className={cn(
                    'text-xs font-mono font-semibold',
                    STORY_STEPS[activeStepIdx].hot ? 'text-rose-300/90' : 'text-zinc-200'
                  )}
                >
                  {STORY_STEPS[activeStepIdx].metric}
                </span>
              </div>

              <ParticleFieldHero height={190} />

              <div className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] font-mono text-zinc-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-zinc-200" />
                  White: normal voice
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#BE123C]" />
                  Maroon: possible clone clue
                </span>
              </div>
              <p className="mt-1 text-center text-[10px] text-zinc-500">
                Move cursor to test detection · click sphere to scan
              </p>

              <h3 className="mt-4 text-base font-semibold text-white">
                {STORY_STEPS[activeStepIdx].title}
              </h3>
              <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">
                {STORY_STEPS[activeStepIdx].detail}
              </p>

              <div className="mt-5 h-1 w-full rounded-full bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-[#9F1239] transition-[width] duration-150"
                  style={{ width: `${Math.round(storyProgress * 100)}%` }}
                />
              </div>

              <Link
                to="/transactions"
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-white hover:text-zinc-300 transition-colors"
              >
                Try the ₹15L approval hold
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </SpotlightCard>
          </div>
        </div>
      </section>

      {/* Compact Side-by-Side Live Acoustic Comparison */}
      <section className="relative z-10 max-w-7xl mx-auto px-6 py-16 border-t border-[#232327]">
        <ScrollReveal>
          <div className="max-w-2xl mb-10">
            <p className="inline-flex items-center gap-2.5 text-xs font-mono uppercase tracking-widest text-zinc-500">
              <span className="h-[1.5px] w-5 bg-[#BE123C]/80 inline-block" />
              Live Visual Comparison
            </p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Natural speech vs. suspected clone
            </h2>
          </div>
        </ScrollReveal>

        <div className="grid md:grid-cols-2 gap-5">
          <ScrollReveal delayMs={40}>
            <SpotlightCard mono className="p-5">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-medium text-white">Normal Human Voice</span>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-zinc-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  LOW RISK
                </span>
              </div>
              <VoiceCompareMesh mode="genuine" height={132} />
              <p className="mt-3 text-xs text-zinc-400">
                Smooth, natural signal. Still remember: low risk does not replace verifying big payments.
              </p>
            </SpotlightCard>
          </ScrollReveal>

          <ScrollReveal delayMs={110}>
            <SpotlightCard mono className="p-5">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-medium text-white">Suspected Cloned Voice</span>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-rose-300/90">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#BE123C]" />
                  FLAGGED
                </span>
              </div>
              <VoiceCompareMesh mode="synthetic" height={132} />
              <p className="mt-3 text-xs text-zinc-400">
                Unusual repeating patterns highlighted in subtle maroon — pauses sensitive actions automatically.
              </p>
            </SpotlightCard>
          </ScrollReveal>
        </div>
      </section>

      {/* Five Questions (simple everyday language) */}
      <section className="relative z-10 max-w-7xl mx-auto px-6 py-16 border-t border-[#232327]">
        <ScrollReveal>
          <div className="max-w-2xl mb-10">
            <p className="inline-flex items-center gap-2.5 text-xs font-mono uppercase tracking-widest text-zinc-500">
              <span className="h-[1.5px] w-5 bg-[#BE123C]/80 inline-block" />
              What VoiceGuard Checks
            </p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Five simple answers for every important call
            </h2>
          </div>
        </ScrollReveal>

        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4 group/cards">
          {FIVE_QUESTIONS.map((item, idx) => {
            const Icon = item.icon;
            return (
              <ScrollReveal
                key={item.title}
                delayMs={idx * 70}
                className="transition-opacity duration-300 group-hover/cards:opacity-55 hover:!opacity-100"
              >
                <SpotlightCard mono tilt className="p-5 flex flex-col h-full">
                  <div className="flex items-center justify-between mb-4">
                    <div className="h-9 w-9 rounded-lg bg-white/[0.06] border border-white/15 flex items-center justify-center">
                      <Icon className="h-4 w-4 text-zinc-100" />
                    </div>
                    <span className="text-[11px] font-mono text-zinc-500">0{idx + 1}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-white">{item.title}</h3>
                  <p className="mt-1.5 text-xs font-medium text-zinc-300 leading-snug">{item.question}</p>
                  <p className="mt-2.5 text-xs text-zinc-500 leading-relaxed flex-1">{item.desc}</p>
                </SpotlightCard>
              </ScrollReveal>
            );
          })}
        </div>
      </section>

      {/* Simple Privacy & Demo Footer */}
      <section className="relative z-10 max-w-7xl mx-auto px-6 pb-24">
        <ScrollReveal>
          <SpotlightCard mono className="p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex items-start gap-4 max-w-2xl">
              <div className="h-10 w-10 rounded-lg bg-white/[0.06] border border-white/15 flex items-center justify-center shrink-0">
                <ShieldCheck className="h-5 w-5 text-white" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-white">Private by default &amp; transparent</h3>
                <p className="mt-1 text-xs sm:text-sm text-zinc-400 leading-relaxed">
                  Audio is checked temporarily and never kept by default. Until the backend server is connected, the
                  app runs clearly in Simulation Mode so you can safely test every step.
                </p>
              </div>
            </div>
            <Link to="/dashboard" className="shrink-0">
              <Button>
                Open Security Center
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </SpotlightCard>
        </ScrollReveal>
      </section>
    </div>
  );
}
