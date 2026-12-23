import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  genderContext?: string;
  compact?: boolean;
  selectedColor?: string | null;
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
 * Renders the brand's official store product photograph with smooth,
 * futuristic crossfade & optical reticle transitions when switching colours.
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
  genderContext,
  compact = false,
  selectedColor,
  showCaption = true,
}) => {
  const [failedUrls, setFailedUrls] = useState<Set<string>>(() => new Set());
  const [ratioMap, setRatioMap] = useState<Record<string, boolean>>({});

  const activeOfficialUrl = useMemo(() => {
    const colorSpecific = resolveColorImageUrl(colorImages, selectedColor);
    if (colorSpecific && !failedUrls.has(colorSpecific)) return colorSpecific;
    if (imageUrl && imageUrl.trim() && !failedUrls.has(imageUrl.trim())) return imageUrl.trim();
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

  // Dual-layer smooth crossfade state so switching colour circles never flashes white
  const [displayedSrc, setDisplayedSrc] = useState<string>(targetSrc);
  const [previousSrc, setPreviousSrc] = useState<string | null>(null);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [isPreloading, setIsPreloading] = useState(false);
  const transitionTimerRef = useRef<number | null>(null);

  // Preload sibling colour photos in drawer view so swatch swaps are instant
  useEffect(() => {
    if (!compact || !colorImages || typeof window === 'undefined') return;
    const urls = Object.values(colorImages).slice(0, 8);
    urls.forEach((url) => {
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
      }, 320);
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

  if (fallbackFailed) {
    return <GarmentPlate category={category} fitLabel={fitLabel} compact={compact} />;
  }

  const isSquareOrWide = ratioMap[displayedSrc] ?? false;
  const prevSquareOrWide = previousSrc ? (ratioMap[previousSrc] ?? isSquareOrWide) : isSquareOrWide;

  return (
    <div
      className={`relative w-full shrink-0 overflow-hidden border-b border-[#23232c] transition-colors duration-300 ${
        isSquareOrWide ? 'bg-white' : 'bg-[#F5F5F4]'
      } ${compact ? 'h-[360px] sm:h-[400px]' : 'aspect-[3/4]'}`}
    >
      {/* Outgoing colour layer for seamless crossfade */}
      {previousSrc && (
        <img
          src={previousSrc}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className={`pointer-events-none absolute inset-0 h-full w-full transition-all duration-300 ease-out opacity-0 scale-[0.985] ${
            prevSquareOrWide ? 'object-contain p-4' : 'object-cover object-top'
          }`}
        />
      )}

      {/* Active colour layer with optical scale-in */}
      <img
        src={displayedSrc}
        alt={selectedColor ? `${title} — ${selectedColor}` : title}
        loading={compact ? 'eager' : 'lazy'}
        referrerPolicy="no-referrer"
        onLoad={(e) => {
          const img = e.currentTarget;
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            const sq = img.naturalWidth / img.naturalHeight > 0.88;
            setRatioMap((prev) => (prev[displayedSrc] === sq ? prev : { ...prev, [displayedSrc]: sq }));
          }
        }}
        onError={() => {
          setFailedUrls((prev) => {
            const next = new Set(prev);
            next.add(displayedSrc);
            return next;
          });
        }}
        className={`relative h-full w-full transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.03] ${
          isTransitioning ? 'scale-[1.015] opacity-95' : 'scale-100 opacity-100'
        } ${isSquareOrWide ? 'object-contain p-4' : 'object-cover object-top'}`}
      />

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
            {usingOfficialPhoto ? 'Official photo' : 'Studio flat-lay'}
          </span>
        </div>
      )}
    </div>
  );
};
