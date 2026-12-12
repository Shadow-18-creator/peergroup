import { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { ModalTrigger } from '../utils/peergroup';

interface NavbarProps {
  onOpenModal: (trigger: ModalTrigger) => void;
  loggedInUserName?: string | null;
  onReturnToDashboard?: () => void;
}

export function PeerGroupLogoMark({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M8.5 22.5L16 8.5L23.5 22.5"
        stroke="#00D9FF"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.85"
      />
      <path
        d="M8.5 22.5H23.5"
        stroke="#7DD3FC"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.55"
      />
      <circle cx="16" cy="8.5" r="3.25" fill="#00D9FF" />
      <circle cx="8.5" cy="22.5" r="2.75" fill="#2563EB" stroke="#7DD3FC" strokeWidth="1.25" />
      <circle cx="23.5" cy="22.5" r="2.75" fill="#2563EB" stroke="#7DD3FC" strokeWidth="1.25" />
      <circle cx="16" cy="17.5" r="1.75" fill="#F8FAFC" />
    </svg>
  );
}

export function Navbar({
  onOpenModal,
  loggedInUserName,
  onReturnToDashboard,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 24);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const handleNavClick = (sectionId: string) => {
    setMobileOpen(false);
    const target = document.getElementById(sectionId);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <header
      className={`fixed top-0 inset-x-0 z-40 transition-colors duration-200 ${
        mobileOpen
          ? 'bg-[#030712] border-b border-white/10 shadow-2xl'
          : scrolled
          ? 'bg-[#030712]/95 border-b border-white/10 shadow-[0_8px_30px_rgba(0,0,0,0.45)]'
          : 'bg-gradient-to-b from-[#030712]/80 to-transparent border-b border-transparent'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand mark + wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D9FF]"
          aria-label="PeerGroup Home"
        >
          <PeerGroupLogoMark className="h-7 w-7 shrink-0" />
          <span className="font-display text-lg font-bold tracking-tight text-[#F8FAFC]">
            PeerGroup
          </span>
        </a>

        {/* Zone 2: Primary navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-8 text-sm font-medium text-[#94A3B8]"
        >
          <a
            href="#session-types"
            onClick={(e) => {
              e.preventDefault();
              handleNavClick('session-types');
            }}
            className="whitespace-nowrap shrink-0 py-1 text-[#CBD5E1] transition-colors hover:text-[#00D9FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D9FF] rounded"
          >
            Explore
          </a>
          <a
            href="#how-it-works"
            onClick={(e) => {
              e.preventDefault();
              handleNavClick('how-it-works');
            }}
            className="whitespace-nowrap shrink-0 py-1 text-[#CBD5E1] transition-colors hover:text-[#00D9FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D9FF] rounded"
          >
            How it works
          </a>
          <a
            href="#storytelling"
            onClick={(e) => {
              e.preventDefault();
              handleNavClick('storytelling');
            }}
            className="whitespace-nowrap shrink-0 py-1 text-[#CBD5E1] transition-colors hover:text-[#00D9FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D9FF] rounded"
          >
            Community
          </a>
        </nav>

        {/* Zone 3: Auth preview actions (desktop) */}
        <div className="hidden md:flex items-center gap-3 shrink-0">
          {loggedInUserName && onReturnToDashboard ? (
            <button
              type="button"
              onClick={onReturnToDashboard}
              className="whitespace-nowrap shrink-0 rounded-lg bg-[#00D9FF] px-4 py-2 text-sm font-semibold text-[#030712] shadow-[0_0_24px_rgba(0,217,255,0.28)] transition-all hover:bg-[#38E2FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer"
            >
              Open dashboard
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onOpenModal('login')}
                className="whitespace-nowrap shrink-0 rounded-lg px-4 py-2 text-sm font-medium text-[#E2E8F0] transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D9FF] cursor-pointer"
              >
                Log in
              </button>
              <button
                type="button"
                onClick={() => onOpenModal('signup')}
                className="whitespace-nowrap shrink-0 rounded-lg bg-[#00D9FF] px-4 py-2 text-sm font-semibold text-[#030712] shadow-[0_0_24px_rgba(0,217,255,0.28)] transition-all hover:bg-[#38E2FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer"
              >
                Create account
              </button>
            </>
          )}
        </div>

        {/* Mobile drawer button */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-controls="mobile-navigation-drawer"
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          className="md:hidden inline-flex h-11 w-11 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-[#F8FAFC] transition-colors hover:border-[#00D9FF]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D9FF] cursor-pointer"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          id="mobile-navigation-drawer"
          className="md:hidden border-t border-white/10 bg-[#050A14] px-4 pt-4 pb-6 shadow-2xl"
        >
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            <a
              href="#session-types"
              onClick={(e) => {
                e.preventDefault();
                handleNavClick('session-types');
              }}
              className="flex min-h-[44px] items-center rounded-lg px-3 text-base font-medium text-[#E2E8F0] hover:bg-white/5 hover:text-[#00D9FF]"
            >
              Explore
            </a>
            <a
              href="#how-it-works"
              onClick={(e) => {
                e.preventDefault();
                handleNavClick('how-it-works');
              }}
              className="flex min-h-[44px] items-center rounded-lg px-3 text-base font-medium text-[#E2E8F0] hover:bg-white/5 hover:text-[#00D9FF]"
            >
              How it works
            </a>
            <a
              href="#storytelling"
              onClick={(e) => {
                e.preventDefault();
                handleNavClick('storytelling');
              }}
              className="flex min-h-[44px] items-center rounded-lg px-3 text-base font-medium text-[#E2E8F0] hover:bg-white/5 hover:text-[#00D9FF]"
            >
              Community
            </a>
          </nav>

          <div className="mt-4 flex flex-col gap-2.5 border-t border-white/10 pt-4">
            {loggedInUserName && onReturnToDashboard ? (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onReturnToDashboard();
                }}
                className="flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#00D9FF] px-4 text-sm font-semibold text-[#030712] transition-colors hover:bg-[#38E2FF] cursor-pointer"
              >
                Open dashboard
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onOpenModal('login');
                  }}
                  className="flex min-h-[44px] w-full items-center justify-center rounded-lg border border-white/15 bg-white/[0.04] px-4 text-sm font-medium text-[#F8FAFC] transition-colors hover:border-white/30 cursor-pointer"
                >
                  Log in
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onOpenModal('signup');
                  }}
                  className="flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#00D9FF] px-4 text-sm font-semibold text-[#030712] transition-colors hover:bg-[#38E2FF] cursor-pointer"
                >
                  Create account
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
