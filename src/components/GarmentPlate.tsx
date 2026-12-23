import React from 'react';

interface GarmentPlateProps {
  category: string;
  fitLabel: string;
  compact?: boolean;
}

/**
 * Technical wireframe garment silhouette fallback if an image asset fails to load.
 */
export const GarmentPlate: React.FC<GarmentPlateProps> = ({ category, fitLabel, compact = false }) => {
  const cat = category.toLowerCase();

  return (
    <div
      className={`relative flex w-full flex-col items-center justify-center overflow-hidden border-b border-[#23232c] bg-[#14141a] ${
        compact ? 'h-56' : 'aspect-[4/3]'
      }`}
    >
      <svg
        viewBox="0 0 180 140"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-28 w-36 text-[#9ca3af]"
        aria-hidden="true"
      >
        <line x1="28" y1="68" x2="152" y2="68" stroke="#2c2c38" strokeDasharray="3 3" strokeWidth="1" />
        <circle cx="28" cy="68" r="2" fill="#60a5fa" />
        <circle cx="152" cy="68" r="2" fill="#60a5fa" />

        {cat.includes('bottom') || cat.includes('trouser') || cat.includes('pant') || cat.includes('short') || cat.includes('skirt') ? (
          <path
            d="M58 22 H122 L128 118 H98 L90 66 L82 118 H52 L58 22 Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
            fill="#1c1c24"
          />
        ) : cat.includes('dress') ? (
          <path
            d="M68 22 Q90 32 112 22 L120 44 L108 50 L126 118 H54 L72 50 L60 44 L68 22 Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
            fill="#1c1c24"
          />
        ) : cat.includes('outer') || cat.includes('jacket') || cat.includes('blazer') ? (
          <>
            <path
              d="M66 22 L42 36 L34 86 L50 88 L56 54 V118 H124 V54 L130 88 L146 86 L138 36 L114 22 L90 46 L66 22 Z"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="round"
              fill="#1c1c24"
            />
            <line x1="90" y1="46" x2="90" y2="118" stroke="currentColor" strokeWidth="1.2" />
          </>
        ) : (
          <path
            d="M66 24 Q90 34 114 24 L144 42 L134 62 L120 55 V116 H60 V55 L46 62 L36 42 L66 24 Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
            fill="#1c1c24"
          />
        )}
      </svg>

      <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-[11px] text-[#7e7e8c]">
        <span>{fitLabel} cut</span>
        <span>Technical silhouette</span>
      </div>
    </div>
  );
};
