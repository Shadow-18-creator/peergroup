interface KnowledgeNetworkSvgProps {
  activeBeat: 0 | 1 | 2;
  reducedMotion: boolean;
}

export function KnowledgeNetworkSvg({
  activeBeat,
  reducedMotion,
}: KnowledgeNetworkSvgProps) {
  const transitionClass = reducedMotion ? '' : 'transition-all duration-700 ease-out';

  const ariaLabel =
    activeBeat === 0
      ? 'Illustration of a single peer hand offering a spark of knowledge'
      : activeBeat === 1
      ? 'Illustration of two peer hands shaking in shared learning'
      : 'Illustration of five peer hands in a circle holding each other';

  return (
    <div className="relative flex h-full w-full items-center justify-center">
      <svg
        viewBox="0 0 420 340"
        className="h-auto w-full max-w-[420px] overflow-visible"
        role="img"
        aria-label={ariaLabel}
      >
        <defs>
          <radialGradient id="handsCoreGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#E0F7FF" stopOpacity="0.95" />
            <stop offset="35%" stopColor="#00D9FF" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#00D9FF" stopOpacity="0" />
          </radialGradient>

          <linearGradient id="pearlHandGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F0F7FF" />
            <stop offset="55%" stopColor="#CBDFF5" />
            <stop offset="100%" stopColor="#8BB2DB" />
          </linearGradient>

          <linearGradient id="cobaltHandGrad" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#3B82F6" />
            <stop offset="55%" stopColor="#1E4B8F" />
            <stop offset="100%" stopColor="#122B57" />
          </linearGradient>

          <filter id="softCyanGlow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="8" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Beat 0: Single Peer Hand */}
        <g
          className={transitionClass}
          style={{
            opacity: activeBeat === 0 ? 1 : 0,
            transform: activeBeat === 0 ? 'scale(1)' : 'scale(0.9)',
            transformOrigin: '210px 170px',
          }}
        >
          <circle cx="210" cy="140" r="68" fill="url(#handsCoreGlow)" />
          <ellipse
            cx="210"
            cy="168"
            rx="116"
            ry="44"
            fill="none"
            stroke="#00D9FF"
            strokeWidth="1.2"
            strokeOpacity="0.4"
          />
          {/* Open upright peer hand */}
          <path
            d="M 184 300 L 184 224 C 170 212 162 192 160 168 L 154 128 C 153 120 164 118 166 126 L 175 162 L 178 106 C 178 97 190 97 190 106 L 191 154 L 198 94 C 198 85 211 85 211 94 L 211 152 L 220 100 C 221 91 233 93 232 102 L 226 158 L 246 142 C 254 136 263 144 256 153 L 236 190 C 231 208 225 220 225 232 L 225 300 Z"
            fill="url(#pearlHandGrad)"
            stroke="#F8FAFC"
            strokeWidth="1.2"
            strokeOpacity="0.7"
          />
          <line
            x1="181"
            y1="242"
            x2="228"
            y2="242"
            stroke="#00D9FF"
            strokeWidth="4"
            strokeLinecap="round"
            filter="url(#softCyanGlow)"
          />
          <polygon
            points="210,124 222,140 210,156 198,140"
            fill="#E0F7FF"
            filter="url(#softCyanGlow)"
          />
        </g>

        {/* Beat 1: Two Hands Shaking */}
        <g
          className={transitionClass}
          style={{
            opacity: activeBeat === 1 ? 1 : 0,
            transform: activeBeat === 1 ? 'scale(1)' : 'scale(0.9)',
            transformOrigin: '210px 170px',
          }}
        >
          <circle cx="210" cy="168" r="64" fill="url(#handsCoreGlow)" />
          <ellipse
            cx="210"
            cy="168"
            rx="132"
            ry="56"
            transform="rotate(-12 210 168)"
            fill="none"
            stroke="#00D9FF"
            strokeWidth="1.2"
            strokeOpacity="0.45"
          />
          <path
            d="M 412 204 L 298 184 C 276 179 258 178 242 182 L 210 190 C 194 194 182 182 186 168 C 190 155 206 146 226 144 L 246 140 C 234 128 218 122 206 128 C 196 133 196 144 205 151 L 240 162 L 306 148 L 412 152 Z"
            fill="url(#cobaltHandGrad)"
            stroke="#38BDF8"
            strokeWidth="1.2"
            strokeOpacity="0.6"
          />
          <path
            d="M 8 198 L 122 182 C 142 178 164 176 184 182 L 218 192 C 234 196 246 184 242 170 C 238 158 224 148 202 145 L 182 141 C 194 129 212 123 224 130 C 232 135 231 146 220 152 L 188 160 L 118 148 L 8 150 Z"
            fill="url(#pearlHandGrad)"
            stroke="#F8FAFC"
            strokeWidth="1.2"
            strokeOpacity="0.7"
          />
          <rect
            x="176"
            y="162"
            width="44"
            height="12"
            rx="6"
            transform="rotate(-8 198 168)"
            fill="url(#cobaltHandGrad)"
            stroke="#7DD3FC"
            strokeWidth="0.9"
          />
          <rect
            x="174"
            y="175"
            width="46"
            height="12"
            rx="6"
            transform="rotate(-5 197 181)"
            fill="url(#cobaltHandGrad)"
            stroke="#7DD3FC"
            strokeWidth="0.9"
          />
          <rect
            x="178"
            y="188"
            width="40"
            height="11"
            rx="5.5"
            transform="rotate(-2 198 193)"
            fill="url(#cobaltHandGrad)"
            stroke="#7DD3FC"
            strokeWidth="0.9"
          />
        </g>

        {/* Beat 2: 5 Hands in a Circle Holding Each Other */}
        <g
          className={transitionClass}
          style={{
            opacity: activeBeat === 2 ? 1 : 0,
            transform: activeBeat === 2 ? 'scale(1)' : 'scale(0.9)',
            transformOrigin: '210px 170px',
          }}
        >
          <circle cx="210" cy="170" r="82" fill="url(#handsCoreGlow)" />
          <circle
            cx="210"
            cy="170"
            r="118"
            fill="none"
            stroke="#00D9FF"
            strokeWidth="1.2"
            strokeOpacity="0.45"
            strokeDasharray="4 6"
          />
          {[0, 72, 144, 216, 288].map((deg, idx) => (
            <g key={deg} transform={`rotate(${deg} 210 170)`}>
              {/* Sculpted forearm + hand gripping neighbor's wrist around the circle */}
              <path
                d="M 278 242 L 244 196 C 238 184 242 162 254 150 L 270 132 C 276 125 268 114 259 121 L 236 138 C 224 146 218 158 220 176 L 232 204 L 254 254 Z"
                fill={idx % 2 === 0 ? 'url(#pearlHandGrad)' : 'url(#cobaltHandGrad)'}
                stroke="#7DD3FC"
                strokeWidth="1.1"
                strokeOpacity="0.7"
              />
              <line
                x1="242"
                y1="210"
                x2="262"
                y2="202"
                stroke="#00D9FF"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </g>
          ))}
          <circle
            cx="210"
            cy="170"
            r="14"
            fill="#E0F7FF"
            filter="url(#softCyanGlow)"
          />
        </g>
      </svg>
    </div>
  );
}
