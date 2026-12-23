import React from 'react';

interface AptumLogoProps {
  surface?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
}

/**
 * APTUM geometric brand emblem & modern architectural wordmark.
 * Combines a precision "A" apex with a glacial-blue biometric caliper beam.
 */
export const AptumLogo: React.FC<AptumLogoProps> = ({
  surface = 'dark',
  size = 'md',
  showTagline = false,
}) => {
  const iconDim = size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-10 w-10' : 'h-8 w-8';
  const wordSize =
    size === 'sm'
      ? 'text-[16px] tracking-[0.22em]'
      : size === 'lg'
        ? 'text-2xl tracking-[0.24em]'
        : 'text-[18px] tracking-[0.22em]';

  const textColor = surface === 'dark' ? 'text-[#f5f5f7]' : 'text-[#09090b]';
  const subColor = surface === 'dark' ? 'text-[#7e7e8c]' : 'text-[#52525b]';
  const tileFill = surface === 'dark' ? '#14141a' : '#09090b';
  const tileStroke = surface === 'dark' ? '#2c2c38' : '#27272a';

  return (
    <span className="inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap select-none">
      <svg
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className={`${iconDim} shrink-0`}
      >
        <rect
          x="1"
          y="1"
          width="34"
          height="34"
          rx="8"
          fill={tileFill}
          stroke={tileStroke}
          strokeWidth="1.25"
        />
        <path
          d="M6.5 9.5V6.5H9.5M26.5 6.5H29.5V9.5M29.5 26.5V29.5H26.5M9.5 29.5H6.5V26.5"
          stroke="#60a5fa"
          strokeOpacity="0.6"
          strokeWidth="1.15"
          strokeLinecap="round"
        />
        <path
          d="M18 7.5L9.2 27.5H13.1L18 15.6L22.9 27.5H26.8L18 7.5Z"
          fill="#f5f5f7"
        />
        <path
          d="M11 21.8H25"
          stroke="#60a5fa"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <circle cx="18" cy="21.8" r="2.1" fill="#09090b" stroke="#93c5fd" strokeWidth="1.5" />
      </svg>

      <span className="flex flex-col leading-none">
        <span className={`font-display font-semibold uppercase ${wordSize} ${textColor}`}>
          APTUM
        </span>
        {showTagline && (
          <span className={`mt-0.5 text-[10px] font-medium tracking-[0.12em] ${subColor}`}>
            ALGORITHMIC FIT
          </span>
        )}
      </span>
    </span>
  );
};
