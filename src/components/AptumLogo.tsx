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
  const iconDim =
    size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-10 w-10' : 'h-7 w-7 sm:h-8 sm:w-8';
  const wordSize =
    size === 'sm'
      ? 'text-[16px] tracking-[0.22em]'
      : size === 'lg'
        ? 'text-2xl tracking-[0.24em]'
        : 'text-[15px] tracking-[0.16em] sm:text-[18px] sm:tracking-[0.22em]';

  const textColor = surface === 'dark' ? 'text-[#f5f5f7]' : 'text-[#09090b]';
  const subColor = surface === 'dark' ? 'text-[#7e7e8c]' : 'text-[#52525b]';
  const ringBorder = surface === 'dark' ? 'border-[#2c2c38]' : 'border-[#27272a]';

  return (
    <span className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap select-none sm:gap-2.5">
      <img
        src="/pwa-192x192.png?v=3"
        alt=""
        aria-hidden="true"
        width={40}
        height={40}
        className={`${iconDim} shrink-0 rounded-lg border ${ringBorder} object-cover shadow-sm`}
      />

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
