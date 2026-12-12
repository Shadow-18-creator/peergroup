import { useEffect, useRef } from 'react';
import { PeerGroupLogoMark } from './Navbar';

interface LoginTransitionOverlayProps {
  visible: boolean;
  reducedMotion: boolean;
  title?: string;
  subtitle?: string;
  onComplete: () => void;
}

export function LoginTransitionOverlay({
  visible,
  reducedMotion,
  title = 'Entering your learning circle…',
  subtitle = 'Learn from peers · Share what you know · Grow together',
  onComplete,
}: LoginTransitionOverlayProps) {
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (!visible) return;
    const duration = reducedMotion ? 150 : 300;
    const timer = window.setTimeout(() => {
      onCompleteRef.current();
    }, duration);
    return () => window.clearTimeout(timer);
  }, [visible, reducedMotion]);

  if (!visible) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center overflow-hidden bg-[#020617]/95 transition-opacity duration-200"
      role="status"
      aria-live="polite"
      data-testid="login-transition-overlay"
    >
      {/* Lightweight CSS radial glow (replaces heavy WebGL shader on login) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle 420px at 50% 50%, rgba(0, 217, 255, 0.14) 0%, rgba(11, 42, 91, 0.25) 45%, rgba(2, 6, 23, 0.96) 100%)',
        }}
      />

      <div className="relative z-10 flex flex-col items-center px-6 text-center">
        <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-[#00D9FF]/40 bg-[#041024]/95 shadow-[0_0_40px_rgba(0,217,255,0.28)]">
          <PeerGroupLogoMark className="h-8 w-8" />
        </div>
        <h2 className="mt-5 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
          {title}
        </h2>
        <p className="mt-2 font-mono-num text-xs tracking-[0.2em] text-[#7DD3FC] uppercase">
          {subtitle}
        </p>
      </div>
    </div>
  );
}
