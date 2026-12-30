import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { resolveActiveColorIndex, stepProductColor } from '../lib/colorSwatches';
import { resolveCleanedImageUrl } from '../lib/cleanedImageOverrides';
import { getStudioLookbookImage } from '../lib/studioLookbook';
import { GarmentPlate } from './GarmentPlate';

interface ProductMediaProps {
  imageUrl?: string;
  colorImages?: Record<string, string>;
  title: string;
  category: string;
  fitLabel: string;
  fabric?: string;
  colors?: string[];
  availableColors?: string[];
  genderContext?: string;
  compact?: boolean;
  selectedColor?: string | null;
  onSelectColor?: (color: string) => void;
  showCaption?: boolean;
}

function resolveColorImageUrl(
  colorImages: Record<string, string> | undefined,
  selectedColor: string | null | undefined
): string | undefined {
  if (!colorImages || !selectedColor) return undefined;
  const target = selectedColor.trim().toLowerCase();
  if (!target) return undefined;
  if (colorImages[target]) return colorImages[target];

  const entries = Object.entries(colorImages);
  const exactCi = entries.find(([k]) => k.trim().toLowerCase() === target);
  if (exactCi) return exactCi[1];

  const normalizedTarget = target.replace(/gray/g, 'grey');
  const partial = entries.find(([k]) => {
    const nk = k.trim().toLowerCase().replace(/gray/g, 'grey');
    return nk.includes(normalizedTarget) || normalizedTarget.includes(nk);
  });
  return partial?.[1];
}

/**
 * Renders the brand's official store product photograph with smooth crossfade
 * and one-by-one swipe/drag colour switching on touch and desktop pointers.
 * Uses `shrink-0` so it never collapses inside flex drawers or mobile modals.
 */
export const ProductMedia: React.FC<ProductMediaProps> = ({
  imageUrl,
  colorImages,
  title,
  category,
  fitLabel,
  fabric,
  colors,
  availableColors,
  genderContext,
  compact = false,
  selectedColor,
  onSelectColor,
  showCaption = true,
}) => {
  const [failedUrls, setFailedUrls] = useState<Set<string>>(() => new Set());
  const [ratioMap, setRatioMap] = useState<Record<string, boolean>>({});
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [slideDirection, setSlideDirection] = useState<'next' | 'prev' | null>(null);

  const uniqueColors = useMemo(() => {
    const source = availableColors && availableColors.length > 0 ? availableColors : colors ?? [];
    return Array.from(new Set(source.map((c) => c.trim()).filter(Boolean)));
  }, [availableColors, colors]);

  const canSwipe = uniqueColors.length > 1 && Boolean(onSelectColor);

  const activeColorIndex = useMemo(
    () => resolveActiveColorIndex(uniqueColors, selectedColor, imageUrl, colorImages),
    [uniqueColors, selectedColor, imageUrl, colorImages]
  );

  const activeOfficialUrl = useMemo(() => {
    const colorSpecificRaw = resolveColorImageUrl(colorImages, selectedColor);
    const colorSpecificCleaned = resolveCleanedImageUrl(colorSpecificRaw);
    if (colorSpecificCleaned && !failedUrls.has(colorSpecificCleaned)) return colorSpecificCleaned;
    if (colorSpecificRaw && colorSpecificRaw !== colorSpecificCleaned && !failedUrls.has(colorSpecificRaw)) {
      return colorSpecificRaw;
    }
    const baseRaw = imageUrl?.trim();
    const baseCleaned = resolveCleanedImageUrl(baseRaw);
    if (baseCleaned && !failedUrls.has(baseCleaned)) return baseCleaned;
    if (baseRaw && baseRaw !== baseCleaned && !failedUrls.has(baseRaw)) return baseRaw;
    return undefined;
  }, [colorImages, selectedColor, imageUrl, failedUrls]);

  const studioFallbackSrc = useMemo(
    () =>
      getStudioLookbookImage({
        category,
        title,
        fit_label: fitLabel,
        fabric,
        colors: selectedColor ? [selectedColor, ...(colors || [])] : colors,
        gender_context: genderContext,
      }),
    [category, title, fitLabel, fabric, selectedColor, colors, genderContext]
  );

  const usingOfficialPhoto = Boolean(activeOfficialUrl);
  const targetSrc = activeOfficialUrl || studioFallbackSrc;
  const fallbackFailed = !usingOfficialPhoto && failedUrls.has(studioFallbackSrc);

  // Dual-layer smooth crossfade state so switching colours never flashes white
  const [displayedSrc, setDisplayedSrc] = useState<string>(targetSrc);
  const [previousSrc, setPreviousSrc] = useState<string | null>(null);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [isPreloading, setIsPreloading] = useState(false);
  const transitionTimerRef = useRef<number | null>(null);

  // Swipe / drag gesture tracking
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    axis: 'undecided' | 'x' | 'y';
  } | null>(null);
  const lastSwipeAtRef = useRef<number>(0);

  const preloadAdjacentColors = () => {
    if (!canSwipe || !colorImages || typeof window === 'undefined') return;
    const prevIdx = (activeColorIndex - 1 + uniqueColors.length) % uniqueColors.length;
    const nextIdx = (activeColorIndex + 1) % uniqueColors.length;
    [uniqueColors[prevIdx], uniqueColors[nextIdx]].forEach((color) => {
      const url = resolveCleanedImageUrl(resolveColorImageUrl(colorImages, color));
      if (!url || failedUrls.has(url)) return;
      const img = new window.Image();
      img.referrerPolicy = 'no-referrer';
      img.src = url;
    });
  };

  // Preload sibling colour photos in drawer view so swipes are instant
  useEffect(() => {
    if (!compact || !colorImages || typeof window === 'undefined') return;
    const urls = Object.values(colorImages).slice(0, 8);
    urls.forEach((rawUrl) => {
      const url = resolveCleanedImageUrl(rawUrl);
      if (!url || failedUrls.has(url)) return;
      const img = new window.Image();
      img.referrerPolicy = 'no-referrer';
      img.src = url;
    });
  }, [compact, colorImages, failedUrls]);

  useEffect(() => {
    if (targetSrc === displayedSrc) return;
    if (typeof window === 'undefined') {
      setDisplayedSrc(targetSrc);
      return;
    }

    let cancelled = false;
    setIsPreloading(true);
    const loader = new window.Image();
    loader.referrerPolicy = 'no-referrer';

    loader.onload = () => {
      if (cancelled) return;
      if (loader.naturalWidth > 0 && loader.naturalHeight > 0) {
        const squareOrWide = loader.naturalWidth / loader.naturalHeight > 0.88;
        setRatioMap((prev) =>
          prev[targetSrc] === squareOrWide ? prev : { ...prev, [targetSrc]: squareOrWide }
        );
      }
      setPreviousSrc(displayedSrc);
      setDisplayedSrc(targetSrc);
      setIsPreloading(false);
      setIsTransitioning(true);
      if (transitionTimerRef.current) window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = window.setTimeout(() => {
        setPreviousSrc(null);
        setIsTransitioning(false);
        setSlideDirection(null);
      }, 300);
    };

    loader.onerror = () => {
      if (cancelled) return;
      setIsPreloading(false);
      setFailedUrls((prev) => {
        const next = new Set(prev);
        next.add(targetSrc);
        return next;
      });
    };

    loader.src = targetSrc;
    return () => {
      cancelled = true;
    };
  }, [targetSrc, displayedSrc]);

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current) window.clearTimeout(transitionTimerRef.current);
    };
  }, []);

  const stepColor = (delta: 1 | -1) => {
    if (!canSwipe || !onSelectColor) return;
    const nextColor = stepProductColor(
      uniqueColors,
      selectedColor,
      delta,
      imageUrl,
      colorImages
    );
    if (!nextColor) return;
    setSlideDirection(delta === 1 ? 'next' : 'prev');
    onSelectColor(nextColor);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canSwipe) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest('button')) return;
    preloadAdjacentColors();
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      axis: 'undecided',
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;

    if (drag.axis === 'undecided') {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.1) {
        drag.axis = 'x';
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if pointer capture is unsupported
        }
      } else {
        drag.axis = 'y';
        return;
      }
    }

    if (drag.axis === 'x') {
      // Softly damped live horizontal feedback so the swipe feels physical
      const clamped = Math.max(-68, Math.min(68, dx * 0.45));
      setDragOffsetX(clamped);
    }
  };

  const finishPointerDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const wasHorizontal = drag.axis === 'x';
    dragRef.current = null;
    setDragOffsetX(0);

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    if (!cancelled && wasHorizontal && Math.abs(dx) >= 32) {
      lastSwipeAtRef.current = Date.now();
      stepColor(dx < 0 ? 1 : -1);
    } else if (wasHorizontal && Math.abs(dx) >= 12) {
      // Prevent accidental card open after a tiny aborted horizontal drag
      lastSwipeAtRef.current = Date.now();
    }
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (Date.now() - lastSwipeAtRef.current < 320) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  if (fallbackFailed) {
    return <GarmentPlate category={category} fitLabel={fitLabel} compact={compact} />;
  }

  const isSquareOrWide = ratioMap[displayedSrc] ?? false;
  const prevSquareOrWide = previousSrc ? (ratioMap[previousSrc] ?? isSquareOrWide) : isSquareOrWide;
  const isActivelyDragging = dragOffsetX !== 0;

  const outgoingSlideClass =
    slideDirection === 'next'
      ? '-translate-x-5 opacity-0'
      : slideDirection === 'prev'
        ? 'translate-x-5 opacity-0'
        : 'scale-[0.985] opacity-0';

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishPointerDrag(e, false)}
      onPointerCancel={(e) => finishPointerDrag(e, true)}
      onMouseEnter={preloadAdjacentColors}
      onClickCapture={handleClickCapture}
      className={`relative w-full shrink-0 overflow-hidden border-b border-[#23232c] transition-colors duration-300 ${
        canSwipe ? 'touch-pan-y select-none' : ''
      } ${isSquareOrWide ? 'bg-white' : 'bg-[#F5F5F4]'} ${
        compact ? 'h-[360px] sm:h-[400px]' : 'aspect-[3/4]'
      }`}
    >
      {/* Outgoing colour layer for directional slide & crossfade */}
      {previousSrc && (
        <img
          src={previousSrc}
          alt=""
          aria-hidden="true"
          draggable={false}
          referrerPolicy="no-referrer"
          className={`pointer-events-none absolute inset-0 h-full w-full transition-all duration-300 ease-out ${outgoingSlideClass} ${
            prevSquareOrWide ? 'object-contain p-4' : 'object-cover object-top'
          }`}
        />
      )}

      {/* Active colour layer with live swipe drag offset and optical glide */}
      <img
        src={displayedSrc}
        alt={selectedColor ? `${title} — ${selectedColor}` : title}
        loading={compact ? 'eager' : 'lazy'}
        draggable={false}
        referrerPolicy="no-referrer"
        onLoad={(e) => {
          const img = e.currentTarget;
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            const sq = img.naturalWidth / img.naturalHeight > 0.88;
            setRatioMap((prev) =>
              prev[displayedSrc] === sq ? prev : { ...prev, [displayedSrc]: sq }
            );
          }
        }}
        onError={() => {
          setFailedUrls((prev) => {
            const next = new Set(prev);
            next.add(displayedSrc);
            return next;
          });
        }}
        style={
          isActivelyDragging
            ? { transform: `translate3d(${dragOffsetX}px, 0, 0)` }
            : undefined
        }
        className={`relative h-full w-full ${
          isActivelyDragging
            ? 'transition-none'
            : 'transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.03]'
        } ${isTransitioning ? 'scale-[1.015] opacity-95' : 'scale-100 opacity-100'} ${
          isSquareOrWide ? 'object-contain p-4' : 'object-cover object-top'
        }`}
      />

      {/* Minimal one-by-one chevron controls for desktop / tap stepping */}
      {canSwipe && (
        <>
          <button
            type="button"
            aria-label={`Previous colour for ${title}`}
            onClick={(e) => {
              e.stopPropagation();
              stepColor(-1);
            }}
            className={`absolute left-2.5 top-1/2 z-20 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full border border-white/15 bg-[#09090b]/55 text-white backdrop-blur-sm transition-all duration-200 hover:border-[#60a5fa]/60 hover:bg-[#09090b]/80 active:scale-95 ${
              compact
                ? 'opacity-80 hover:opacity-100'
                : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
            }`}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label={`Next colour for ${title}`}
            onClick={(e) => {
              e.stopPropagation();
              stepColor(1);
            }}
            className={`absolute right-2.5 top-1/2 z-20 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full border border-white/15 bg-[#09090b]/55 text-white backdrop-blur-sm transition-all duration-200 hover:border-[#60a5fa]/60 hover:bg-[#09090b]/80 active:scale-95 ${
              compact
                ? 'opacity-80 hover:opacity-100'
                : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
            }`}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </>
      )}

      {/* Minimal swipe pagination dots in detail drawer */}
      {canSwipe && compact && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-[#09090b]/55 px-2.5 py-1.5 backdrop-blur-sm"
        >
          {uniqueColors.slice(0, 8).map((color, idx) => (
            <span
              key={`${color}-${idx}`}
              className={`h-1.5 rounded-full transition-all duration-200 ${
                idx === activeColorIndex
                  ? 'w-4 bg-[#ffffff]'
                  : 'w-1.5 bg-white/40'
              }`}
            />
          ))}
        </div>
      )}

      {/* Subtle futuristic optical shimmer bar while switching colours */}
      {(isPreloading || isTransitioning) && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
        >
          <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#60a5fa] to-transparent opacity-90 shadow-[0_0_12px_rgba(96,165,250,0.85)] transition-opacity duration-200" />
          <div className="absolute inset-0 bg-gradient-to-b from-[#60a5fa]/10 via-transparent to-transparent transition-opacity duration-300" />
        </div>
      )}

      {showCaption && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-[#09090b]/85 via-[#09090b]/35 to-transparent px-4 pb-2.5 pt-8 text-[11px] font-medium text-[#f5f5f7]">
          <span className="truncate">{fitLabel}</span>
          <span className="shrink-0 text-[#d4d4dc]">
            {canSwipe
              ? `${activeColorIndex + 1}/${uniqueColors.length} · Swipe`
              : usingOfficialPhoto
                ? 'Official photo'
                : 'Studio flat-lay'}
          </span>
        </div>
      )}
    </div>
  );
};
