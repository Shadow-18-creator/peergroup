import { ArrowUpRight, Award, Layers, UserCheck, Users } from 'lucide-react';
import { SESSION_TYPES, type ModalTrigger, type SessionTypeItem } from '../utils/peergroup';

interface SessionTypesSectionProps {
  onSelectSessionType: (trigger: ModalTrigger) => void;
}

function SessionIcon({ name }: { name: SessionTypeItem['iconName'] }) {
  const iconClass = 'h-5 w-5 text-[#00D9FF]';
  switch (name) {
    case 'users':
      return <Users className={iconClass} aria-hidden="true" />;
    case 'layers':
      return <Layers className={iconClass} aria-hidden="true" />;
    case 'user-check':
      return <UserCheck className={iconClass} aria-hidden="true" />;
    case 'award':
      return <Award className={iconClass} aria-hidden="true" />;
  }
}

export function SessionTypesSection({ onSelectSessionType }: SessionTypesSectionProps) {
  return (
    <section
      id="session-types"
      aria-labelledby="session-types-heading"
      className="relative border-t border-white/10 bg-[#030712] py-24 sm:py-28 lg:py-32"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <p className="font-mono-num text-xs font-medium tracking-[0.2em] text-[#7DD3FC] uppercase">
              Session formats
            </p>
            <h2
              id="session-types-heading"
              className="mt-4 font-display text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-4xl lg:text-5xl"
              style={{ textWrap: 'balance' }}
            >
              Choose how you learn and share.
            </h2>
          </div>

          <p className="max-w-md text-base leading-relaxed text-[#94A3B8]">
            Every Peer profile lets you learn and share from one unified space—drop into free community rooms, offer private learning sessions, or host masterclasses later.
          </p>
        </div>

        <div className="mt-14 grid grid-cols-1 gap-6 md:grid-cols-2 lg:gap-7">
          {SESSION_TYPES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSessionType(item.id)}
              className="pg-session-card group flex flex-col justify-between rounded-2xl border border-white/10 bg-[#071022]/75 p-7 sm:p-8 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D9FF] cursor-pointer"
            >
              <div>
                <div className="flex items-center justify-between gap-4">
                  <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#00D9FF]/25 bg-[#00D9FF]/10">
                    <SessionIcon name={item.iconName} />
                  </div>

                  <span className="text-xs font-medium tracking-wide text-[#7DD3FC]">
                    {item.tag}
                  </span>
                </div>

                <h3 className="mt-6 font-display text-2xl font-bold tracking-tight text-[#F8FAFC] transition-colors group-hover:text-white">
                  {item.title}
                </h3>

                <p className="mt-3 text-base leading-relaxed text-[#94A3B8]">
                  {item.description}
                </p>
              </div>

              <div className="mt-7 flex items-center justify-between border-t border-white/10 pt-5 text-sm font-medium text-[#CBD5E1] transition-colors group-hover:text-[#00D9FF]">
                <span>Request early access</span>
                <ArrowUpRight
                  className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  aria-hidden="true"
                />
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
