import React, { useRef } from 'react';
import { resolveColorSwatch, stepProductColor } from '../lib/colorSwatches';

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
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastSwipeAtRef = useRef<number>(0);

  if (!colors || colors.length === 0) return null;

  const uniqueColors = Array.from(new Set(colors.map((c) => c.trim()).filter(Boolean)));
  if (uniqueColors.length === 0) return null;

  const canSwipe = uniqueColors.length > 1 && Boolean(onSelectColor);
  const dotSize = size === 'md' ? 'h-6 w-6' : 'h-3.5 w-3.5';

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canSwipe) return;
    swipeStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canSwipe || !onSelectColor || !swipeStartRef.current) return;
    const dx = e.clientX - swipeStartRef.current.x;
    const dy = e.clientY - swipeStartRef.current.y;
    swipeStartRef.current = null;

    if (Math.abs(dx) >= 24 && Math.abs(dx) > Math.abs(dy) * 1.1) {
      lastSwipeAtRef.current = Date.now();
      const nextColor = stepProductColor(uniqueColors, selectedColor, dx < 0 ? 1 : -1);
      if (nextColor) {
        onSelectColor(nextColor);
      }
    }
  };

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        swipeStartRef.current = null;
      }}
      className={`flex flex-wrap items-center gap-2 ${canSwipe ? 'touch-pan-y select-none' : ''}`}
    >
      <div className="flex flex-wrap items-center gap-2" role="list" aria-label="Available colours">
        {uniqueColors.map((color, idx) => {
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
                  if (Date.now() - lastSwipeAtRef.current < 280) return;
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
          {selectedColor || `${uniqueColors.length} ${uniqueColors.length === 1 ? 'colour' : 'colours'}`}
        </span>
      )}
    </div>
  );
};
