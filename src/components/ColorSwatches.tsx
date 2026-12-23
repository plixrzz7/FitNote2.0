import React from 'react';
import { resolveColorSwatch } from '../lib/colorSwatches';

interface ColorSwatchesProps {
  colors: string[];
  selectedColor?: string | null;
  onSelectColor?: (color: string) => void;
  size?: 'sm' | 'md';
  showLabel?: boolean;
}

export const ColorSwatches: React.FC<ColorSwatchesProps> = ({
  colors,
  selectedColor,
  onSelectColor,
  size = 'sm',
  showLabel = false,
}) => {
  if (!colors || colors.length === 0) return null;

  const dotSize = size === 'md' ? 'h-6 w-6' : 'h-3.5 w-3.5';

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex flex-wrap items-center gap-2" role="list" aria-label="Available colours">
        {Array.from(new Set(colors)).map((color, idx) => {
          const swatch = resolveColorSwatch(color);
          const isSelected = selectedColor?.toLowerCase() === color.toLowerCase();
          const bgStyle: React.CSSProperties = swatch.isStriped
            ? {
                backgroundImage: `repeating-linear-gradient(90deg, ${swatch.hex} 0px, ${swatch.hex} 2px, #f4f4f5 2px, #f4f4f5 4px)`,
              }
            : { backgroundColor: swatch.hex };

          const ringClasses = isSelected
            ? 'scale-110 ring-2 ring-[#60a5fa] ring-offset-2 ring-offset-[#121217] shadow-[0_0_12px_rgba(96,165,250,0.45)]'
            : swatch.isLight
              ? 'border border-[#52525e] hover:border-[#93c5fd]'
              : 'border border-white/25 hover:border-[#93c5fd]';

          if (onSelectColor) {
            return (
              <button
                key={`${color}-${idx}`}
                type="button"
                role="listitem"
                title={swatch.label}
                aria-label={`Colour: ${swatch.label}`}
                aria-pressed={isSelected}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectColor(color);
                }}
                style={bgStyle}
                className={`${dotSize} cursor-pointer rounded-full transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:scale-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#60a5fa] ${ringClasses}`}
              />
            );
          }

          return (
            <span
              key={`${color}-${idx}`}
              role="listitem"
              title={swatch.label}
              aria-label={`Colour: ${swatch.label}`}
              style={bgStyle}
              className={`inline-block ${dotSize} rounded-full ${ringClasses}`}
            />
          );
        })}
      </div>

      {showLabel && (
        <span className="text-[11px] capitalize text-[#8e8e9c]">
          {selectedColor || `${colors.length} ${colors.length === 1 ? 'colour' : 'colours'}`}
        </span>
      )}
    </div>
  );
};
