import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Camera,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Info,
  Lock,
  Ruler,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { DynamicBrandOffsetState } from '../lib/brandCalibration';
import { evaluateGarmentFit } from '../lib/fitEngine';
import { getAvailableColors } from '../lib/colorSwatches';
import { triggerHaptic } from '../lib/microInteractions';
import { validateCheckoutSizeAgainstProfile } from '../lib/profileNormalization';
import {
  cleanFabricText,
  compareBodyProfileToChart,
  compareFlatGarmentWidth,
  formatProductPrice,
  getGarmentFitGuidance,
  resolveChartsForProduct,
  sanitizeRetailerUrl,
} from '../lib/sizingEngine';
import type {
  Brand,
  CatalogFitOutcome,
  DisplayCurrencyCode,
  FitFeedbackOutcome,
  FitProfile,
  Measurement,
  Product,
  ProductVariant,
  SizeChart,
} from '../types/fitnote';
import { ColorSwatches } from './ColorSwatches';
import { ProductMedia } from './ProductMedia';

interface ProductDetailDrawerProps {
  product: Product | null;
  brand: Brand | undefined;
  variants: ProductVariant[];
  charts: SizeChart[];
  measurements: Measurement[];
  profile: FitProfile | null;
  dynamicBrandOffsets?: DynamicBrandOffsetState;
  recordedCatalogOutcome?: CatalogFitOutcome | null;
  onSubmitCatalogFeedback?: (payload: {
    product: Product;
    brandName: string;
    sizeSelected: string;
    outcome: CatalogFitOutcome;
  }) => void;
  isSaved: boolean;
  onClose: () => void;
  onToggleSave: (productId: string) => void;
  onOpenProfile: () => void;
  onOpenAiScan: () => void;
  onRecordFitFeedback: (
    brandName: string,
    productTitle: string,
    category: string,
    sizeLabel: string,
    outcome: FitFeedbackOutcome
  ) => void;
  displayCurrency?: DisplayCurrencyCode;
}

export const ProductDetailDrawer: React.FC<ProductDetailDrawerProps> = ({
  product,
  brand,
  charts,
  measurements,
  profile,
  dynamicBrandOffsets,
  recordedCatalogOutcome = null,
  onSubmitCatalogFeedback,
  isSaved,
  onClose,
  onToggleSave,
  onOpenProfile,
  onOpenAiScan,
  onRecordFitFeedback,
  displayCurrency = 'SGD',
}) => {
  const [flatWidthInput, setFlatWidthInput] = useState<string>('52');
  const [selectedColor, setSelectedColor] = useState<string>('');
  const [selectedSize, setSelectedSize] = useState<string>('');
  const [recordedOutcome, setRecordedOutcome] = useState<CatalogFitOutcome | null>(null);
  const [showSizeChart, setShowSizeChart] = useState(false);
  const [showFlatCompare, setShowFlatCompare] = useState(false);
  const [showFitDetails, setShowFitDetails] = useState(false);
  const [lockPulseKey, setLockPulseKey] = useState(0);

  const availableColors = useMemo(
    () => (product ? getAvailableColors(product) : []),
    [product]
  );

  const resolved = useMemo(
    () => (product ? resolveChartsForProduct(product, charts, measurements) : null),
    [product, charts, measurements]
  );

  const bodyOutcome = useMemo(() => {
    if (!product || !resolved?.bodyChart) return null;
    return compareBodyProfileToChart(resolved.bodyChart, measurements, profile, product.category);
  }, [product, resolved, measurements, profile]);

  const availableSizes = useMemo(
    () => bodyOutcome?.rows.map((r) => r.size_label) ?? [],
    [bodyOutcome]
  );

  useEffect(() => {
    setSelectedColor(availableColors[0] ?? '');
    setRecordedOutcome(recordedCatalogOutcome);
    setShowSizeChart(false);
    setShowFlatCompare(false);
  }, [product?.product_id, availableColors, recordedCatalogOutcome]);

  useEffect(() => {
    if (!product) return;
    if (bodyOutcome?.status === 'matched' && bodyOutcome.recommended_size) {
      setSelectedSize(bodyOutcome.recommended_size);
      setLockPulseKey((k) => k + 1);
      triggerHaptic('lock');
    } else if (availableSizes.length > 0) {
      const midIdx = Math.min(availableSizes.length - 1, Math.floor(availableSizes.length / 2));
      setSelectedSize(availableSizes[midIdx]);
    } else {
      setSelectedSize('');
    }
  }, [product?.product_id, bodyOutcome?.recommended_size, bodyOutcome?.status, availableSizes]);

  useEffect(() => {
    if (profile?.chest_cm) {
      const easeByPref: Record<FitProfile['preference'], number> = {
        fitted: 2.5,
        regular: 5.0,
        relaxed: 7.5,
        oversized: 10.0,
      };
      const suggested =
        Math.round((profile.chest_cm / 2 + (easeByPref[profile.preference] ?? 5)) * 2) / 2;
      setFlatWidthInput(String(Math.min(85, Math.max(32, suggested))));
    }
  }, [profile?.chest_cm, profile?.preference]);

  const parsedFlat = useMemo(() => {
    const n = Number.parseFloat(flatWidthInput);
    return Number.isFinite(n) ? n : null;
  }, [flatWidthInput]);

  const flatOutcome = useMemo(() => {
    if (!resolved?.flatChart) return null;
    return compareFlatGarmentWidth(resolved.flatChart, measurements, parsedFlat);
  }, [resolved, measurements, parsedFlat]);

  const garmentGuidance = useMemo(
    () => (product ? getGarmentFitGuidance(product, profile?.preference) : null),
    [product, profile?.preference]
  );

  const checkoutValidation = useMemo(() => {
    if (!product || !selectedSize) return null;
    return validateCheckoutSizeAgainstProfile(
      product,
      selectedSize,
      charts,
      measurements,
      profile
    );
  }, [product, selectedSize, charts, measurements, profile]);

  const selectedSizeRow = useMemo(
    () => bodyOutcome?.rows.find((r) => r.size_label === selectedSize) ?? null,
    [bodyOutcome, selectedSize]
  );

  const fitEval = useMemo(() => {
    if (!product || !bodyOutcome) return null;
    return evaluateGarmentFit(
      product,
      brand?.name ?? 'Unknown',
      bodyOutcome,
      profile,
      dynamicBrandOffsets,
      selectedSize || undefined
    );
  }, [product, brand?.name, bodyOutcome, profile, dynamicBrandOffsets, selectedSize]);

  if (!product || !resolved) return null;

  const safeProductUrl = sanitizeRetailerUrl(product.product_url);
  const safeGuideUrl = sanitizeRetailerUrl(product.size_guide_url);
  const cleanFabric = cleanFabricText(product.fabric);
  const activeColorLabel = selectedColor || availableColors[0] || '';

  const handleSelectSize = (size: string) => {
    setSelectedSize(size);
    setLockPulseKey((k) => k + 1);
    if (bodyOutcome?.status === 'matched' && bodyOutcome.recommended_size === size) {
      triggerHaptic('lock');
    } else if (bodyOutcome?.status === 'matched' && bodyOutcome.recommended_size) {
      triggerHaptic('warning');
    } else {
      triggerHaptic('tap');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`${product.title} details`}
        onClick={(e) => e.stopPropagation()}
        className="aptum-drawer-in flex h-full w-full max-w-lg flex-col overflow-hidden border-l border-[#23232c] bg-[#0e0e12] text-[#f5f5f7] shadow-2xl"
      >
        {/* Minimal Fixed Top Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#23232c] bg-[#0e0e12]/95 px-5 py-3.5 backdrop-blur-md">
          <div className="min-w-0 truncate text-sm font-semibold tracking-tight text-[#ffffff]">
            {brand?.name ?? 'Brand'}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                onToggleSave(product.product_id);
              }}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                isSaved
                  ? 'border-[#ffffff] bg-[#ffffff] text-[#09090b]'
                  : 'border-[#2c2c38] bg-[#16161d] text-[#f5f5f7] hover:border-[#60a5fa]'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" fill={isSaved ? 'currentColor' : 'none'} />
              <span>{isSaved ? 'Saved' : 'Save'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close product panel"
              className="grid h-9 w-9 place-items-center rounded-lg border border-[#2c2c38] bg-[#16161d] text-[#f5f5f7] transition-colors hover:border-[#60a5fa]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Dedicated Scrollable Body — Hero Photo Never Shrinks */}
        <div className="flex-1 overflow-y-auto">
          <ProductMedia
            imageUrl={product.image_url}
            colorImages={product.color_images}
            title={product.title}
            category={product.category}
            fitLabel={product.fit_label}
            fabric={product.fabric}
            colors={product.colors}
            availableColors={availableColors}
            genderContext={product.gender_context}
            compact
            selectedColor={activeColorLabel}
            onSelectColor={(color) => {
              triggerHaptic('tap');
              setSelectedColor(color);
            }}
            showCaption={false}
          />

          <div className="flex flex-col gap-5 p-5 sm:p-6">
            {/* Clean Contiguous Title, Price & Essentials */}
            <div>
              <div className="flex items-start justify-between gap-4">
                <h2 className="font-display text-xl font-semibold leading-snug tracking-[-0.02em] text-[#ffffff] sm:text-2xl">
                  {product.title}
                </h2>
                <span className="shrink-0 font-mono text-lg font-semibold text-[#ffffff] tabular-nums">
                  {formatProductPrice(
                    product.price,
                    product.currency,
                    'Check site',
                    displayCurrency
                  )}
                </span>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#9c9cab]">
                <span>{product.gender_context || 'Unisex'}</span>
                <span aria-hidden="true">·</span>
                <span>{product.category}</span>
                <span aria-hidden="true">·</span>
                <span>{product.fit_label}</span>
                {cleanFabric !== 'Fabric details not listed' &&
                  cleanFabric !== 'See official store page' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{cleanFabric}</span>
                    </>
                  )}
              </div>

              {/* Interactive Colour Swatches */}
              {availableColors.length > 0 && (
                <div className="mt-4 border-t border-[#1e1e27] pt-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#a1a1aa]">
                      Colour{availableColors.length > 1 ? `s (${availableColors.length})` : ''}
                    </span>
                    <span className="font-semibold capitalize text-[#ffffff]">
                      {activeColorLabel}
                    </span>
                  </div>
                  <div className="mt-2.5">
                    <ColorSwatches
                      colors={availableColors}
                      selectedColor={activeColorLabel}
                      onSelectColor={(color) => {
                        triggerHaptic('tap');
                        setSelectedColor(color);
                      }}
                      size="md"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Contiguous Size Selector + Direct Checkout Validation Against Saved Profile */}
            {availableSizes.length > 0 && (
              <div className="rounded-xl border border-[#23232c] bg-[#121217] p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#ffffff]">Select size for checkout</span>
                  {bodyOutcome?.status === 'matched' && bodyOutcome.recommended_size && (
                    <span className="font-mono text-[#60a5fa] tabular-nums">
                      Profile match: {bodyOutcome.recommended_size}
                    </span>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {availableSizes.map((sz) => {
                    const isPicked = selectedSize === sz;
                    const isRecommended =
                      bodyOutcome?.status === 'matched' && bodyOutcome.recommended_size === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => handleSelectSize(sz)}
                        className={`relative inline-flex min-w-[44px] items-center justify-center gap-1 rounded-lg border px-3 py-2 font-mono text-xs font-semibold transition-all duration-150 ${
                          isPicked
                            ? 'border-[#ffffff] bg-[#ffffff] text-[#09090b]'
                            : isRecommended
                              ? 'border-[#60a5fa]/65 bg-[#3b82f6]/12 text-[#93c5fd] hover:border-[#60a5fa]'
                              : 'border-[#2c2c38] bg-[#16161d] text-[#d4d4dc] hover:border-[#60a5fa]/60 hover:text-[#ffffff]'
                        }`}
                      >
                        <span>{sz}</span>
                        {isRecommended && (
                          <Lock
                            className={`h-3 w-3 ${isPicked ? 'text-[#2563eb]' : 'text-[#60a5fa]'}`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Live Direct Checkout Validation Status */}
                {checkoutValidation && (
                  <div
                    key={`${selectedSize}-${lockPulseKey}`}
                    className={`aptum-lock-settle mt-4 rounded-lg border p-3.5 text-xs ${
                      checkoutValidation.state === 'locked_match'
                        ? 'border-[#34d399]/35 bg-[#34d399]/8'
                        : checkoutValidation.state === 'between_sizes'
                          ? 'border-[#60a5fa]/40 bg-[#3b82f6]/10'
                          : checkoutValidation.state === 'mismatch_tight' ||
                              checkoutValidation.state === 'mismatch_loose' ||
                              checkoutValidation.state === 'outside_range'
                            ? 'border-[#fbbf24]/40 bg-[#f59e0b]/10'
                            : 'border-[#272732] bg-[#0e0e13]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {checkoutValidation.state === 'locked_match' ? (
                        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#34d399]" />
                      ) : checkoutValidation.state === 'between_sizes' ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#60a5fa]" />
                      ) : checkoutValidation.state === 'no_profile' ? (
                        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#60a5fa]" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#fbbf24]" />
                      )}

                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-[#ffffff]">
                          {checkoutValidation.headline}
                        </p>
                        <p className="mt-1 leading-relaxed text-[#d4d4dc]">
                          {checkoutValidation.detail}
                        </p>
                        {checkoutValidation.deltaSummary && !fitEval && (
                          <p className="mt-1.5 font-mono text-[11px] text-[#9c9cab] tabular-nums">
                            {checkoutValidation.deltaSummary}
                          </p>
                        )}
                        {fitEval && checkoutValidation.state !== 'no_profile' && (
                          <div className="mt-2.5 border-t border-[#ffffff]/8 pt-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <span className="text-[#e4e4ec]">
                                {fitEval.plainEnglishWhy}
                              </span>
                              <span className="shrink-0 font-mono font-semibold text-[#60a5fa] tabular-nums">
                                {fitEval.confidenceScore}% match
                              </span>
                            </div>

                            {fitEval.warnings.length > 0 && (
                              <p className="mt-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                                {fitEval.warnings[0]}
                              </p>
                            )}

                            <button
                              type="button"
                              onClick={() => setShowFitDetails((prev) => !prev)}
                              aria-expanded={showFitDetails}
                              className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#93c5fd] transition-colors hover:text-white"
                            >
                              <span>{showFitDetails ? 'Hide fit details' : 'See fit details'}</span>
                              <ChevronDown
                                className={`h-3 w-3 transition-transform duration-200 ${
                                  showFitDetails ? 'rotate-180' : ''
                                }`}
                              />
                            </button>

                            {showFitDetails && (
                              <div className="mt-2 space-y-1.5 rounded-md border border-[#23232c] bg-[#0b0b10] p-2.5 text-[11px]">
                                <div className="font-medium text-[#d4d4dc]">
                                  {fitEval.fabricSpec.label}
                                </div>
                                <p className="font-mono leading-relaxed text-[#c9d1df] tabular-nums">
                                  {fitEval.zoneSummary}
                                </p>
                                <p className="text-[#93c5fd]">
                                  Silhouette ({fitEval.silhouetteMatchScore}%): {fitEval.silhouetteInsight}
                                </p>
                                {fitEval.sizeShiftedByEngine && fitEval.recommendedSize && (
                                  <p className="font-medium text-[#93c5fd]">
                                    Ease-adjusted recommendation: Size {fitEval.recommendedSize} ({fitEval.fitPreference} preference)
                                  </p>
                                )}
                                {fitEval.fitAlertHeadline && (
                                  <p className="font-medium text-[#fbbf24]">
                                    {fitEval.fitAlertHeadline} · {fitEval.fabricSpec.shortNote}
                                  </p>
                                )}
                                {fitEval.warnings.slice(1).map((warning, wIdx) => (
                                  <p key={wIdx} className="text-amber-200">
                                    {warning}
                                  </p>
                                ))}
                                {fitEval.crossBrand?.summary && (
                                  <p className="text-[#9c9cab]">
                                    Cross-brand:{' '}
                                    <span className="font-mono text-[#e4e4e7]">
                                      {fitEval.crossBrand.summary}
                                    </span>
                                  </p>
                                )}
                                {(fitEval.friendlySanityPrompts.length > 0 || fitEval.sanityWarnings.length > 0) && (
                                  <p className="text-[#fbbf24]">
                                    {fitEval.friendlySanityPrompts[0] ?? `Check: ${fitEval.sanityWarnings[0]}`}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                        {garmentGuidance && checkoutValidation.state !== 'no_profile' && !fitEval && (
                          <p className="mt-1.5 leading-relaxed text-[#a1a1aa]">{garmentGuidance}</p>
                        )}

                        {/* Quick-fix action when user selects a mismatched size */}
                        {(checkoutValidation.state === 'mismatch_tight' ||
                          checkoutValidation.state === 'mismatch_loose') &&
                          checkoutValidation.recommendedSize && (
                            <div className="mt-3 flex flex-wrap items-center gap-2.5">
                              <button
                                type="button"
                                onClick={() =>
                                  handleSelectSize(checkoutValidation.recommendedSize!)
                                }
                                className="rounded-md bg-[#ffffff] px-3 py-1.5 text-xs font-semibold text-[#09090b] transition-colors hover:bg-[#e4e4e7]"
                              >
                                Switch to {checkoutValidation.recommendedSize}
                              </button>
                            </div>
                          )}

                        {checkoutValidation.state === 'no_profile' && (
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={onOpenAiScan}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#ffffff] px-3.5 py-2 text-xs font-semibold text-[#09090b] transition-colors hover:bg-[#e4e4e7]"
                            >
                              <Camera className="h-3.5 w-3.5 text-[#2563eb]" />
                              <span>Start AI Fit Scan</span>
                            </button>
                            <button
                              type="button"
                              onClick={onOpenProfile}
                              className="rounded-lg border border-[#2c2c38] bg-[#16161d] px-3 py-2 text-xs font-medium text-[#f5f5f7] transition-colors hover:border-[#60a5fa]"
                            >
                              Normalize from a brand
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Direct Checkout CTA gated/validated by Saved Profile */}
                {safeProductUrl && (
                  <div className="mt-4">
                    {checkoutValidation?.canProceedDirectly ? (
                      <a
                        href={safeProductUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => triggerHaptic('success')}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#ffffff] px-5 py-3.5 text-sm font-semibold text-[#09090b] transition-colors hover:bg-[#e4e4e7]"
                      >
                        <ShieldCheck className="h-4 w-4 text-[#059669]" />
                        <span>
                          Checkout Size {selectedSize} on {brand?.name ?? 'Official Store'}
                        </span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    ) : (
                      <a
                        href={safeProductUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#343442] bg-[#16161d] px-5 py-3.5 text-sm font-semibold text-[#f5f5f7] transition-colors hover:border-[#60a5fa] hover:bg-[#1c1c26]"
                      >
                        <span>
                          {checkoutValidation?.state === 'no_profile'
                            ? `Shop on ${brand?.name ?? 'Official Store'} without fit check`
                            : `Proceed with Size ${selectedSize} on ${brand?.name ?? 'Store'} anyway`}
                        </span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                )}

                {/* Compact Profile & Proprietary Data-Moat Feedback Row */}
                {brand && (
                  <div className="mt-4 space-y-3 border-t border-[#1f1f29] pt-3.5 text-xs">
                    <div className="flex flex-col gap-2">
                      <span className="text-[11px] text-[#9c9cab]">
                        How did {selectedSize || bodyOutcome?.recommended_size || 'this size'} fit?
                      </span>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(
                          [
                            { id: 'fits_small', label: 'Fits Small', legacy: 'too_tight' as const },
                            { id: 'perfect_fit', label: 'Perfect Fit', legacy: 'perfect' as const },
                            { id: 'fits_large', label: 'Fits Large', legacy: 'too_loose' as const },
                            { id: 'returned', label: 'Returned', legacy: null },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              triggerHaptic('lock');
                              setRecordedOutcome(opt.id);
                              const sizeUsed = selectedSize || bodyOutcome?.recommended_size || 'Unknown';
                              if (onSubmitCatalogFeedback) {
                                onSubmitCatalogFeedback({
                                  product,
                                  brandName: brand.name,
                                  sizeSelected: sizeUsed,
                                  outcome: opt.id,
                                });
                              }
                              if (opt.legacy && profile) {
                                onRecordFitFeedback(
                                  brand.name,
                                  product.title,
                                  product.category,
                                  sizeUsed,
                                  opt.legacy
                                );
                              }
                            }}
                            className={`rounded-md border px-2 py-1.5 text-[10.5px] font-semibold transition-colors ${
                              recordedOutcome === opt.id
                                ? 'border-[#ffffff] bg-[#ffffff] text-[#09090b]'
                                : 'border-[#2c2c38] bg-[#16161d] text-[#d4d4dc] hover:border-[#60a5fa] hover:text-[#ffffff]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 text-[11px]">
                      <button
                        type="button"
                        onClick={onOpenAiScan}
                        className="inline-flex items-center gap-1.5 font-semibold text-[#60a5fa] hover:text-[#93c5fd]"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        <span>Rescan</span>
                      </button>
                      <span className="text-[#3f3f4e]" aria-hidden="true">
                        ·
                      </span>
                      <button
                        type="button"
                        onClick={onOpenProfile}
                        className="font-medium text-[#a1a1aa] hover:text-[#ffffff]"
                      >
                        Edit normalized profile
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Strictly Isolated Garment Measurement Breakdown (never shown in main product grid) */}
            {selectedSizeRow && profile && (profile.chest_cm || profile.waist_cm || profile.hips_cm) && (
              <div className="rounded-xl border border-[#23232c] bg-[#121217] p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#ffffff]">
                    Measurement Breakdown · Size {selectedSizeRow.size_label}
                  </span>
                  <span className="font-mono text-[11px] text-[#7e7e8c]">
                    Normalized cm
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2.5 text-xs">
                  {selectedSizeRow.chest_cm !== null && (
                    <div className="rounded-lg border border-[#1f1f29] bg-[#0e0e13] p-3">
                      <p className="text-[11px] text-[#7e7e8c]">
                        {product.gender_context === 'Men' ? 'Chest' : 'Bust'}
                      </p>
                      <p className="mt-1 font-mono text-sm font-semibold text-[#ffffff] tabular-nums">
                        {selectedSizeRow.chest_range ?? `${selectedSizeRow.chest_cm.toFixed(1)} cm`}
                      </p>
                      {selectedSizeRow.chest_delta_cm !== null && (
                        <p
                          className={`mt-0.5 font-mono text-[11px] tabular-nums ${
                            Math.abs(selectedSizeRow.chest_delta_cm) <= 3.5
                              ? 'text-[#34d399]'
                              : 'text-[#fbbf24]'
                          }`}
                        >
                          {selectedSizeRow.chest_delta_cm >= 0 ? '+' : ''}
                          {selectedSizeRow.chest_delta_cm.toFixed(1)} cm vs you
                        </p>
                      )}
                    </div>
                  )}
                  {selectedSizeRow.waist_cm !== null && (
                    <div className="rounded-lg border border-[#1f1f29] bg-[#0e0e13] p-3">
                      <p className="text-[11px] text-[#7e7e8c]">Waist</p>
                      <p className="mt-1 font-mono text-sm font-semibold text-[#ffffff] tabular-nums">
                        {selectedSizeRow.waist_range ?? `${selectedSizeRow.waist_cm.toFixed(1)} cm`}
                      </p>
                      {selectedSizeRow.waist_delta_cm !== null && (
                        <p
                          className={`mt-0.5 font-mono text-[11px] tabular-nums ${
                            Math.abs(selectedSizeRow.waist_delta_cm) <= 3.5
                              ? 'text-[#34d399]'
                              : 'text-[#fbbf24]'
                          }`}
                        >
                          {selectedSizeRow.waist_delta_cm >= 0 ? '+' : ''}
                          {selectedSizeRow.waist_delta_cm.toFixed(1)} cm vs you
                        </p>
                      )}
                    </div>
                  )}
                  {selectedSizeRow.hips_cm !== null && (
                    <div className="rounded-lg border border-[#1f1f29] bg-[#0e0e13] p-3">
                      <p className="text-[11px] text-[#7e7e8c]">Hips</p>
                      <p className="mt-1 font-mono text-sm font-semibold text-[#ffffff] tabular-nums">
                        {selectedSizeRow.hips_range ?? `${selectedSizeRow.hips_cm.toFixed(1)} cm`}
                      </p>
                      {selectedSizeRow.hips_delta_cm !== null && (
                        <p
                          className={`mt-0.5 font-mono text-[11px] tabular-nums ${
                            Math.abs(selectedSizeRow.hips_delta_cm) <= 3.5
                              ? 'text-[#34d399]'
                              : 'text-[#fbbf24]'
                          }`}
                        >
                          {selectedSizeRow.hips_delta_cm >= 0 ? '+' : ''}
                          {selectedSizeRow.hips_delta_cm.toFixed(1)} cm vs you
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Progressive Disclosure Accordions for Official Size Chart & Flat-Lay Check */}
            <div className="divide-y divide-[#1f1f29] border-t border-[#1f1f29]">
              {resolved.bodyChart && bodyOutcome && bodyOutcome.rows.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowSizeChart((prev) => !prev)}
                    aria-expanded={showSizeChart}
                    className="flex w-full items-center justify-between py-3.5 text-left text-xs font-semibold text-[#d4d4dc] transition-colors hover:text-[#ffffff]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Ruler className="h-3.5 w-3.5 text-[#60a5fa]" />
                      <span>Full Official {brand?.name} Size Chart</span>
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 text-[#7e7e8c] transition-transform duration-200 ${
                        showSizeChart ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {showSizeChart && (
                    <div className="space-y-3 pb-4">
                      <div className="overflow-x-auto rounded-lg border border-[#23232c] bg-[#121217]">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#23232c] bg-[#16161d] text-[#a1a1aa]">
                              <th className="px-3 py-2">Size</th>
                              {bodyOutcome.rows.some((r) => r.chest_cm !== null) && (
                                <th className="px-3 py-2">
                                  {product.gender_context === 'Men'
                                    ? 'Chest'
                                    : product.gender_context === 'Women'
                                      ? 'Bust'
                                      : 'Chest / Bust'}
                                </th>
                              )}
                              {bodyOutcome.rows.some((r) => r.waist_cm !== null) && (
                                <th className="px-3 py-2">Waist</th>
                              )}
                              {bodyOutcome.rows.some((r) => r.hips_cm !== null) && (
                                <th className="px-3 py-2">Hips</th>
                              )}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#1f1f27] font-mono tabular-nums">
                            {bodyOutcome.rows.map((r) => {
                              const isRec =
                                bodyOutcome.status === 'matched' &&
                                bodyOutcome.recommended_size === r.size_label;
                              return (
                                <tr
                                  key={r.size_label}
                                  className={isRec ? 'bg-[#3b82f6]/15' : ''}
                                >
                                  <td className="whitespace-nowrap px-3 py-2 font-sans font-semibold text-[#ffffff]">
                                    {r.size_label}
                                    {isRec && (
                                      <span className="ml-1.5 text-[11px] font-semibold text-[#60a5fa]">
                                        You
                                      </span>
                                    )}
                                  </td>
                                  {bodyOutcome.rows.some((x) => x.chest_cm !== null) && (
                                    <td className="whitespace-nowrap px-3 py-2 text-[#e4e4e7]">
                                      {r.chest_range ??
                                        (r.chest_cm ? `${r.chest_cm.toFixed(1)} cm` : '—')}
                                    </td>
                                  )}
                                  {bodyOutcome.rows.some((x) => x.waist_cm !== null) && (
                                    <td className="whitespace-nowrap px-3 py-2 text-[#e4e4e7]">
                                      {r.waist_range ??
                                        (r.waist_cm ? `${r.waist_cm.toFixed(1)} cm` : '—')}
                                    </td>
                                  )}
                                  {bodyOutcome.rows.some((x) => x.hips_cm !== null) && (
                                    <td className="whitespace-nowrap px-3 py-2 text-[#e4e4e7]">
                                      {r.hips_range ??
                                        (r.hips_cm ? `${r.hips_cm.toFixed(1)} cm` : '—')}
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {safeGuideUrl && (
                        <a
                          href={safeGuideUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#60a5fa] hover:text-[#93c5fd]"
                        >
                          <span>View official {brand?.name} size guide</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}

              {resolved.flatChart && flatOutcome && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowFlatCompare((prev) => !prev)}
                    aria-expanded={showFlatCompare}
                    className="flex w-full items-center justify-between py-3.5 text-left text-xs font-semibold text-[#d4d4dc] transition-colors hover:text-[#ffffff]"
                  >
                    <span>Compare flat-lay garment width</span>
                    <ChevronDown
                      className={`h-4 w-4 text-[#7e7e8c] transition-transform duration-200 ${
                        showFlatCompare ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {showFlatCompare && (
                    <div className="space-y-3 pb-4">
                      <label className="flex flex-col gap-1.5 text-xs text-[#a1a1aa]">
                        <span>Flat chest width of a similar garment you own (cm)</span>
                        <input
                          type="number"
                          min={20}
                          max={100}
                          step={0.5}
                          value={flatWidthInput}
                          onChange={(e) => setFlatWidthInput(e.target.value)}
                          className="h-10 rounded-lg border border-[#2c2c38] bg-[#121217] px-3 font-mono text-sm text-[#ffffff] tabular-nums focus:border-[#60a5fa] focus:outline-none"
                        />
                      </label>

                      {flatOutcome.status === 'matched' && (
                        <p className="text-xs text-[#d4d4dc]">
                          <strong className="text-[#ffffff]">
                            Closest match: {flatOutcome.closest_size}
                          </strong>{' '}
                          — {flatOutcome.fit_note}
                        </p>
                      )}
                      {flatOutcome.status === 'abstained' && (
                        <p className="text-xs text-[#fbbf24]">{flatOutcome.abstention_reason}</p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
};
