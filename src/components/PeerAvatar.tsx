import { useEffect, useState } from 'react';
import { getInitials } from '../utils/phase2';

interface PeerAvatarProps {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PeerAvatarProps['size']>, string> = {
  xs: 'h-7 w-7 text-[10px]',
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-16 w-16 text-lg',
  xl: 'h-24 w-24 text-2xl',
};

export function PeerAvatar({
  src,
  name,
  size = 'md',
  className = '',
}: PeerAvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const sizeClass = SIZE_CLASSES[size];
  const hasPhoto = Boolean(src && src.trim().length > 0 && !failed);

  if (hasPhoto) {
    return (
      <img
        src={src}
        alt={`${name} profile portrait`}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${sizeClass} shrink-0 rounded-full object-cover object-top border border-white/15 bg-[#0A162E] ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={`${name} avatar`}
      className={`${sizeClass} shrink-0 inline-flex items-center justify-center rounded-full border border-[#00D9FF]/35 bg-gradient-to-br from-[#0B2A5B] to-[#041024] font-display font-bold text-[#7DD3FC] select-none ${className}`}
    >
      {getInitials(name)}
    </div>
  );
}
