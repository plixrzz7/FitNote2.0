import React from 'react';

interface RadialScanPulseProps {
  size?: 'sm' | 'md' | 'lg';
  label?: string;
  sublabel?: string;
  locked?: boolean;
  className?: string;
}

/**
 * Architectural radial scan pulse replacing generic loading spinners across APTUM.
 * Uses GPU-compositor-only transform & opacity animations with prefers-reduced-motion compliance.
 */
export const RadialScanPulse: React.FC<RadialScanPulseProps> = ({
  size = 'md',
  label,
  sublabel,
  locked = false,
  className = '',
}) => {
  if (size === 'sm') {
    return (
      <span
        aria-hidden="true"
        className={`relative inline-flex h-4 w-4 shrink-0 items-center justify-center ${className}`}
      >
        <span
          className={`aptum-radial-ring absolute inset-0 rounded-full border ${
            locked ? 'border-[#34d399]' : 'border-[#60a5fa]'
          }`}
        />
        <span
          className={`aptum-radial-ring-delayed absolute inset-0 rounded-full border ${
            locked ? 'border-[#34d399]/60' : 'border-[#60a5fa]/60'
          }`}
        />
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            locked ? 'bg-[#34d399]' : 'bg-[#60a5fa]'
          }`}
        />
      </span>
    );
  }

  const dim = size === 'lg' ? 'h-24 w-24' : 'h-12 w-12';
  const coreDim = size === 'lg' ? 'h-3 w-3' : 'h-2 w-2';
  const ringColor = locked ? 'border-[#34d399]' : 'border-[#60a5fa]';
  const coreColor = locked ? 'bg-[#34d399]' : 'bg-[#60a5fa]';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center text-center ${className}`}
    >
      <div className={`relative grid place-items-center ${dim}`}>
        <span
          aria-hidden="true"
          className={`aptum-radial-ring absolute inset-0 rounded-full border ${ringColor}`}
        />
        <span
          aria-hidden="true"
          className={`aptum-radial-ring-delayed absolute inset-1.5 rounded-full border ${ringColor}/70`}
        />
        <span
          aria-hidden="true"
          className={`absolute inset-3 rounded-full border border-dashed ${
            locked ? 'border-[#34d399]/60' : 'border-[#60a5fa]/45'
          } aptum-radial-sweep`}
        />
        <span
          aria-hidden="true"
          className={`relative z-10 rounded-full ${coreDim} ${coreColor} shadow-[0_0_16px_rgba(96,165,250,0.75)]`}
        />
      </div>
      {label && (
        <p className="mt-4 font-display text-sm font-semibold tracking-tight text-[#ffffff]">
          {label}
        </p>
      )}
      {sublabel && (
        <p className="mt-1 max-w-xs text-xs leading-relaxed text-[#a1a1aa]">{sublabel}</p>
      )}
    </div>
  );
};
