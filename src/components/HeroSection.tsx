import type { ReactNode } from 'react';
import { ArrowRight, Users } from 'lucide-react';
import type { ModalTrigger } from '../utils/peergroup';

interface HeroSectionProps {
  reducedMotion: boolean;
  activeLearnersCount: number;
  sessionLearnersCount: number;
  rainBackground: ReactNode;
  onOpenModal: (trigger: ModalTrigger) => void;
}

export function HeroSection({
  reducedMotion,
  activeLearnersCount,
  sessionLearnersCount,
  rainBackground,
  onOpenModal,
}: HeroSectionProps) {
  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  };

  return (
    <section
      id="top"
      aria-labelledby="hero-heading"
      className="relative min-h-screen w-full overflow-hidden bg-[#030508] flex flex-col justify-between"
    >
      {/* High-Visibility Cyan Digital Rain Background Layer */}
      <div className="absolute inset-0 z-0 opacity-95" data-testid="hero-digital-rain">
        {rainBackground}
      </div>

      {/* Measured Atmospheric Scrim — Keeps Left Typography Crisp While Letting Cyan Rain Shine */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1]"
        style={{
          background:
            'linear-gradient(to right, rgba(3, 5, 8, 0.80) 0%, rgba(3, 5, 8, 0.48) 46%, rgba(3, 5, 8, 0.16) 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-28 z-[1]"
        style={{
          background:
            'linear-gradient(to bottom, rgba(3, 5, 8, 0.72) 0%, rgba(3, 5, 8, 0) 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-36 z-[2]"
        style={{
          background:
            'linear-gradient(to top, #030712 0%, rgba(3, 5, 8, 0.72) 48%, rgba(3, 5, 8, 0) 100%)',
        }}
      />

      {/* Subtle Editorial 4-Point Star Accent on Far Right */}
      <svg
        aria-hidden="true"
        viewBox="0 0 36 36"
        fill="none"
        className="pointer-events-none hidden lg:block absolute right-8 top-1/2 -translate-y-1/2 z-[5] h-7 w-7 text-[#E0F7FF]/80 drop-shadow-[0_0_12px_rgba(0,229,255,0.65)]"
      >
        <path
          d="M18 1C18.9 10.6 25.4 17.1 35 18C25.4 18.9 18.9 25.4 18 35C17.1 25.4 10.6 18.9 1 18C10.6 17.1 17.1 10.6 18 1Z"
          fill="currentColor"
        />
      </svg>

      {/* Main Content Container */}
      <div className="relative z-10 mx-auto flex flex-1 w-full max-w-7xl items-center px-4 pt-24 pb-10 sm:px-6 lg:px-8 lg:pt-24 lg:pb-12">
        <div className="grid w-full grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-10">
          {/* Left Editorial Column */}
          <div className="lg:col-span-7">
            {/* Uppercase Tracked Kicker with Glowing Cyan Dot */}
            <div className="inline-flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-[#00E5FF] shadow-[0_0_10px_#00E5FF,0_0_18px_rgba(0,229,255,0.8)]"
              />
              <p className="font-mono-num text-[11px] font-semibold tracking-[0.24em] text-[#7DD3FC] uppercase sm:text-xs">
                A LIVING NETWORK OF SHARED KNOWLEDGE
              </p>
            </div>

            {/* 4-Line Stacked Editorial Display Headline */}
            <h1
              id="hero-heading"
              className="mt-5 font-display text-[clamp(3.25rem,7vw,6.25rem)] font-extrabold leading-[0.98] tracking-[-0.035em]"
            >
              <span className="block text-white">Learn</span>
              <span className="block text-white">together.</span>
              <span className="block pg-cyan-glow-text">Grow</span>
              <span className="block pg-cyan-glow-text">together.</span>
            </h1>

            <p className="mt-6 max-w-lg text-base leading-relaxed text-[#CBD5E1] sm:text-lg">
              Learn from peers. Share what you know. Grow together—and turn every
              conversation into your next breakthrough.
            </p>

            {/* Visually Equal Peer-to-Peer Actions */}
            <div className="mt-7 flex flex-col gap-3.5 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={() => scrollToSection('session-types')}
                className="inline-flex min-h-[48px] flex-1 sm:flex-initial items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#00E5FF] px-6 py-3 text-base font-semibold text-[#030508] shadow-[0_0_32px_rgba(0,229,255,0.34)] transition-all hover:bg-[#53EEFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer"
              >
                <span>Explore live sessions</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onOpenModal('share')}
                className="inline-flex min-h-[48px] flex-1 sm:flex-initial items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#00E5FF]/65 bg-[#00E5FF]/14 px-6 py-3 text-base font-semibold text-white shadow-[0_0_26px_rgba(0,229,255,0.18)] transition-all hover:border-[#00E5FF] hover:bg-[#00E5FF]/24 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] cursor-pointer"
              >
                <span>Share what you know</span>
                <ArrowRight className="h-4 w-4 text-[#00E5FF]" aria-hidden="true" />
              </button>
            </div>

            {/* Live Learning Activity Stat */}
            <div className="mt-6 flex items-center gap-3 text-sm text-[#CBD5E1]">
              <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                {!reducedMotion && (
                  <span className="pg-live-ring absolute inset-0 rounded-full bg-[#00E5FF]" />
                )}
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#00E5FF] shadow-[0_0_8px_#00E5FF]" />
              </span>
              <p>
                <span className="font-mono-num font-semibold text-white">
                  {activeLearnersCount}
                </span>{' '}
                peers are learning right now
              </p>
            </div>
          </div>

          {/* Right Column: Floating Glassmorphism Live-Session Card */}
          <div className="lg:col-span-5 lg:flex lg:justify-end lg:pr-6">
            <aside
              aria-label="Featured live session"
              className={`w-full max-w-md rounded-2xl border border-white/15 bg-[#050C18]/65 p-6 sm:p-7 backdrop-blur-md shadow-[0_24px_64px_rgba(0,0,0,0.65),0_0_42px_rgba(0,217,255,0.1)] ${
                reducedMotion ? '' : 'pg-float-card'
              }`}
            >
              {/* Live Now Header */}
              <div className="flex items-center justify-between gap-4">
                <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.14em] text-[#00E5FF]">
                  <span className="relative flex h-2 w-2" aria-hidden="true">
                    {!reducedMotion && (
                      <span className="pg-live-ring absolute inset-0 rounded-full bg-[#00E5FF]" />
                    )}
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-[#00E5FF]" />
                  </span>
                  <span>LIVE NOW</span>
                </div>
                <span className="font-mono-num text-xs text-[#94A3B8]">
                  Room #14
                </span>
              </div>

              {/* Session Details */}
              <div className="mt-5">
                <h2 className="font-display text-2xl font-bold tracking-tight text-white">
                  JavaScript for Beginners
                </h2>
                <p className="mt-1.5 text-sm font-medium text-[#7DD3FC]">
                  hosted by Arjun Mehta
                </p>
                <p className="mt-3 text-sm leading-relaxed text-[#CBD5E1]">
                  Interactive walkthrough of functions, async basics, and live Q&amp;A with fellow peers.
                </p>
              </div>

              {/* Divider + Stat */}
              <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-5">
                <div className="flex items-center gap-2 text-sm text-[#CBD5E1]">
                  <Users className="h-4 w-4 text-[#7DD3FC]" aria-hidden="true" />
                  <span>
                    <span
                      className="font-mono-num font-semibold text-white"
                      data-testid="live-session-count"
                    >
                      {sessionLearnersCount}
                    </span>{' '}
                    peers joined
                  </span>
                </div>
                <span className="text-xs text-[#94A3B8]">Free • Open</span>
              </div>

              {/* Action Button */}
              <button
                type="button"
                onClick={() => onOpenModal('live-session')}
                className="mt-5 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#00E5FF]/45 bg-[#00E5FF]/15 px-4 py-2.5 text-sm font-semibold text-white transition-all hover:border-[#00E5FF] hover:bg-[#00E5FF] hover:text-[#030508] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] cursor-pointer"
              >
                <span>Join session →</span>
              </button>
            </aside>
          </div>
        </div>
      </div>

      {/* Bottom Edge Framing: Centered Pill Scroll Indicator & Right Vertical SCROLL Label */}
      <div className="relative z-10 mx-auto flex w-full max-w-7xl items-end justify-center px-4 pb-6 sm:px-6 lg:px-8 lg:pb-7">
        <button
          type="button"
          onClick={() => scrollToSection('storytelling')}
          aria-label="Scroll to story section"
          className="group inline-flex h-10 w-6 items-start justify-center rounded-full border border-white/25 bg-[#030508]/60 p-1.5 transition-colors hover:border-[#00E5FF]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] cursor-pointer"
        >
          <span
            aria-hidden="true"
            className="pg-scroll-dot block h-2 w-1 rounded-full bg-[#00E5FF] shadow-[0_0_8px_#00E5FF]"
          />
        </button>

        {/* Vertical Editorial SCROLL Label (Bottom-Right Edge) */}
        <button
          type="button"
          onClick={() => scrollToSection('storytelling')}
          aria-label="Scroll down to discover PeerGroup"
          className="hidden sm:inline-flex flex-col items-center gap-2.5 absolute right-6 bottom-6 lg:right-8 lg:bottom-7 text-[#94A3B8] transition-colors hover:text-[#00E5FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] rounded cursor-pointer"
        >
          <span
            className="font-mono-num text-[10px] font-medium tracking-[0.28em] uppercase"
            style={{ writingMode: 'vertical-rl' }}
          >
            SCROLL
          </span>
          <span
            aria-hidden="true"
            className="block h-8 w-px bg-gradient-to-b from-[#00E5FF]/75 to-transparent"
          />
        </button>
      </div>
    </section>
  );
}
