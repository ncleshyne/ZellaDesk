import { useId } from 'react';
import { cn } from '../lib/utils';

interface BrandLogoProps {
  size?: 'sm' | 'lg';
  className?: string;
}

export function BrandLogo({ size = 'sm', className }: BrandLogoProps) {
  const isLarge = size === 'lg';
  const uid = useId().replace(/:/g, '');
  const gradId = `dz-stroke-${uid}`;
  const maskId = `dz-knockout-${uid}`;

  return (
    <div
      className={cn(
        'inline-flex items-center min-w-0 bg-transparent',
        isLarge ? 'gap-3.5' : 'gap-2.5',
        className
      )}
    >
      <svg
        viewBox="0 0 100 96"
        fill="none"
        aria-hidden="true"
        className={cn(
          'shrink-0 bg-transparent overflow-visible',
          isLarge ? 'w-16 h-16' : 'w-11 h-11'
        )}
      >
        <defs>
          <linearGradient
            id={gradId}
            x1="8"
            y1="82"
            x2="90"
            y2="20"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#3B3246" />
            <stop offset="55%" stopColor="#6E5F73" />
            <stop offset="100%" stopColor="#9A8370" />
          </linearGradient>

          <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="96">
            <rect x="0" y="0" width="100" height="96" fill="white" />
            {/* Clean transparent knockout behind the sweeping upward arrow */}
            <path
              d="M 6.5 74.5 C 18 59, 32 58.5, 44 57 C 58 55.5, 73 43, 90.5 23"
              stroke="black"
              strokeWidth="6.4"
              strokeLinecap="round"
            />
          </mask>
        </defs>

        {/* Interlocking Double-Line Delta & Zero (masked around the arrow for true transparency) */}
        <g mask={`url(#${maskId})`}>
          {/* Outer Zero oval */}
          <ellipse
            cx="61"
            cy="53"
            rx="19"
            ry="33.5"
            stroke={`url(#${gradId})`}
            strokeWidth="2.4"
          />

          {/* Inner Zero meridian ring sharing top and bottom poles */}
          <ellipse
            cx="61"
            cy="53"
            rx="11"
            ry="33.5"
            stroke={`url(#${gradId})`}
            strokeWidth="2.1"
          />

          {/* Outer Delta triangle */}
          <path
            d="M 42.1 54.8 L 31.5 31 L 13.5 74 L 46.2 74"
            stroke={`url(#${gradId})`}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Inner Delta triangle */}
          <path
            d="M 16.9 74 L 31.5 38.6 L 46.2 74"
            stroke={`url(#${gradId})`}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Delicate outer accent arcs & dots */}
          <path
            d="M 15.6 60.5 L 26.2 35.2"
            stroke={`url(#${gradId})`}
            strokeWidth="1.25"
            strokeLinecap="round"
            strokeOpacity="0.72"
          />
          <circle cx="28" cy="31" r="1.35" fill={`url(#${gradId})`} fillOpacity="0.82" />

          <path
            d="M 42.6 54 C 52 52.5, 59.5 48.2, 65 44.2"
            stroke={`url(#${gradId})`}
            strokeWidth="1.25"
            strokeLinecap="round"
            strokeOpacity="0.72"
          />
          <circle cx="67.5" cy="42.3" r="1.35" fill={`url(#${gradId})`} fillOpacity="0.82" />

          <path
            d="M 81.8 40.8 C 84.4 53.5, 83.2 69.5, 76.5 81.5"
            stroke={`url(#${gradId})`}
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeOpacity="0.62"
          />
        </g>

        {/* Sweeping Upward Arrow & Right Tip Accent */}
        <path
          d="M 6.5 74.5 C 18 59, 32 58.5, 44 57 C 58 55.5, 73 43, 90.5 23"
          stroke={`url(#${gradId})`}
          strokeWidth="2.55"
          strokeLinecap="round"
        />
        <path
          d="M 82.4 25.2 L 90.5 23 L 89.2 31.3"
          stroke={`url(#${gradId})`}
          strokeWidth="2.55"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 80.6 39.8 L 84.3 36.2"
          stroke={`url(#${gradId})`}
          strokeWidth="1.25"
          strokeLinecap="round"
          strokeOpacity="0.72"
        />
        <circle cx="86" cy="34.5" r="1.35" fill={`url(#${gradId})`} fillOpacity="0.82" />
      </svg>

      <span
        className={cn(
          'font-brand font-extrabold tracking-[-0.02em] leading-none text-[#241E2B] whitespace-nowrap',
          isLarge ? 'text-[28px]' : 'text-[20px]'
        )}
      >
        Delta Zero
      </span>
    </div>
  );
}
