import { useEffect, useRef, useState } from 'react';
import {
  STORY_BEATS,
  computeBeatTargetScrollY,
  computeStoryProgress,
} from '../utils/peergroup';
import { KnowledgeNetwork3D } from './KnowledgeNetwork3D';

interface StorytellingSectionProps {
  reducedMotion: boolean;
}

export function StorytellingSection({ reducedMotion }: StorytellingSectionProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [activeBeat, setActiveBeat] = useState<0 | 1 | 2>(0);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let rafId = 0;

    const updateFromScroll = () => {
      rafId = 0;
      const el = sectionRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const sectionTop = window.scrollY + rect.top;
      const result = computeStoryProgress(
        window.scrollY,
        sectionTop,
        el.offsetHeight,
        window.innerHeight
      );
      setProgress(result.progress);
      setActiveBeat((prev) => (prev === result.activeBeat ? prev : result.activeBeat));
    };

    const onScrollOrResize = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(updateFromScroll);
    };

    updateFromScroll();
    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, []);

  const jumpToBeat = (beatIndex: 0 | 1 | 2) => {
    setActiveBeat(beatIndex);
    const el = sectionRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const sectionTop = window.scrollY + rect.top;
    const targetY = computeBeatTargetScrollY(
      beatIndex,
      sectionTop,
      el.offsetHeight,
      window.innerHeight
    );
    window.scrollTo({
      top: targetY,
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  };

  const currentStory = STORY_BEATS[activeBeat];

  return (
    <section
      id="storytelling"
      ref={sectionRef}
      aria-label="About PeerGroup"
      data-testid="storytelling-section"
      data-active-beat={activeBeat}
      className="relative min-h-[300vh] w-full bg-[#030712]"
    >
      {/* Sticky Full-Viewport Stage */}
      <div
        className="sticky top-0 flex h-screen w-full items-center overflow-hidden transition-colors duration-700"
        style={{
          background: `radial-gradient(ellipse 75% 65% at 72% 48%, ${currentStory.gradientTo} 0%, ${currentStory.gradientFrom} 72%)`,
        }}
      >
        {/* Ambient radial highlight layer */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-700"
          style={{
            background: `radial-gradient(circle 480px at 72% 50%, ${currentStory.accentGlow}, transparent 75%)`,
          }}
        />

        <div className="relative z-10 mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
            {/* Left Column: Progress Indicator + Storytelling Copy */}
            <div className="flex items-start gap-6 sm:gap-8 lg:col-span-6">
              {/* Vertical Progress Bar + Clickable Beat Dots */}
              <div
                className="flex flex-col items-center gap-3 pt-1 shrink-0"
                role="tablist"
                aria-label="Story chapters"
              >
                <div className="relative h-24 w-[2px] overflow-hidden rounded-full bg-white/15">
                  <div
                    className="w-full rounded-full bg-[#00D9FF] transition-transform duration-150 origin-top"
                    style={{
                      height: '100%',
                      transform: `scaleY(${Math.max(0.12, progress)})`,
                    }}
                  />
                </div>

                <div className="flex flex-col gap-2.5">
                  {STORY_BEATS.map((beat) => {
                    const isActive = beat.id === activeBeat;
                    return (
                      <button
                        key={beat.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        aria-label={`Jump to chapter ${beat.indexLabel}: ${beat.headline}`}
                        onClick={() => jumpToBeat(beat.id as 0 | 1 | 2)}
                        className="group flex h-8 w-8 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D9FF] cursor-pointer"
                      >
                        <span
                          className={`block rounded-full transition-all duration-300 ${
                            isActive
                              ? 'h-3 w-3 bg-[#00D9FF] shadow-[0_0_12px_rgba(0,217,255,0.8)]'
                              : 'h-2 w-2 bg-white/30 group-hover:bg-[#7DD3FC]'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active Story Beat Stage */}
              <div className="flex-1">
                <div className="mb-5 flex items-center gap-3">
                  <span
                    className="font-mono-num text-sm font-semibold tracking-[0.14em] text-[#00D9FF]"
                    data-testid="story-progress-label"
                  >
                    {currentStory.indexLabel}
                  </span>
                  <span className="h-px w-10 bg-white/20" aria-hidden="true" />
                  <span className="text-xs font-medium text-[#94A3B8]">
                    The PeerGroup Philosophy
                  </span>
                </div>

                {/* CSS Grid stack prevents any height overlap with caption below */}
                <div className="grid">
                  {STORY_BEATS.map((beat) => {
                    const isActive = beat.id === activeBeat;
                    const isPast = beat.id < activeBeat;
                    const translateClass = reducedMotion
                      ? ''
                      : isActive
                      ? 'translate-y-0'
                      : isPast
                      ? '-translate-y-6'
                      : 'translate-y-6';

                    return (
                      <article
                        key={beat.id}
                        aria-hidden={!isActive}
                        className={`col-start-1 row-start-1 transition-all duration-500 ease-out ${translateClass} ${
                          isActive
                            ? 'opacity-100 pointer-events-auto'
                            : 'opacity-0 pointer-events-none'
                        }`}
                      >
                        <h2
                          className="font-display text-3xl font-bold leading-[1.12] tracking-tight text-[#F8FAFC] sm:text-4xl lg:text-5xl"
                          style={{ textWrap: 'balance' }}
                        >
                          {beat.headline}
                        </h2>
                        <p className="mt-5 max-w-lg text-base leading-relaxed text-[#CBD5E1] sm:text-lg">
                          {beat.body}
                        </p>
                      </article>
                    );
                  })}
                </div>

                <p className="mt-8 text-xs font-medium text-[#7DD3FC]/90">
                  {currentStory.networkCaption}
                </p>
              </div>
            </div>

            {/* Right Column: Interactive 3D Hands Holding Sculpture */}
            <div className="h-[340px] sm:h-[400px] lg:col-span-6 lg:h-[min(460px,calc(100vh-140px))]">
              <KnowledgeNetwork3D
                activeBeat={activeBeat}
                reducedMotion={reducedMotion}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
