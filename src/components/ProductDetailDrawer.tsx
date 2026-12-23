import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Camera,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Info,
  Ruler,
  X,
} from 'lucide-react';
import { getAvailableColors } from '../lib/colorSwatches';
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
}

export const ProductDetailDrawer: React.FC<ProductDetailDrawerProps> = ({
  product,
  brand,
  charts,
  measurements,
  profile,
  isSaved,
  onClose,
  onToggleSave,
  onOpenProfile,
  onOpenAiScan,
  onRecordFitFeedback,
}) => {
  const [flatWidthInput, setFlatWidthInput] = useState<string>('52');
  const [selectedColor, setSelectedColor] = useState<string>('');
  const [recordedOutcome, setRecordedOutcome] = useState<FitFeedbackOutcome | null>(null);
  const [showSizeChart, setShowSizeChart] = useState(false);
  const [showFlatCompare, setShowFlatCompare] = useState(false);

  const availableColors = useMemo(
    () => (product ? getAvailableColors(product) : []),
    [product]
  );

  useEffect(() => {
    setSelectedColor(availableColors[0] ?? '');
    setRecordedOutcome(null);
    setShowSizeChart(false);
    setShowFlatCompare(false);
  }, [product?.product_id, availableColors]);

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

  const resolved = useMemo(
    () => (product ? resolveChartsForProduct(product, charts, measurements) : null),
    [product, charts, measurements]
  );

  const parsedFlat = useMemo(() => {
    const n = Number.parseFloat(flatWidthInput);
    return Number.isFinite(n) ? n : null;
  }, [flatWidthInput]);

  const flatOutcome = useMemo(() => {
    if (!resolved?.flatChart) return null;
    return compareFlatGarmentWidth(resolved.flatChart, measurements, parsedFlat);
  }, [resolved, measurements, parsedFlat]);

  const bodyOutcome = useMemo(() => {
    if (!product || !resolved?.bodyChart) return null;
    return compareBodyProfileToChart(resolved.bodyChart, measurements, profile, product.category);
  }, [product, resolved, measurements, profile]);

  const garmentGuidance = useMemo(
    () => (product ? getGarmentFitGuidance(product, profile?.preference) : null),
    [product, profile?.preference]
  );

  if (!product || !resolved) return null;

  const safeProductUrl = sanitizeRetailerUrl(product.product_url);
  const safeGuideUrl = sanitizeRetailerUrl(product.size_guide_url);
  const cleanFabric = cleanFabricText(product.fabric);
  const activeColorLabel = selectedColor || availableColors[0] || '';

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
        className="flex h-full w-full max-w-lg flex-col overflow-hidden border-l border-[#23232c] bg-[#0e0e12] text-[#f5f5f7] shadow-2xl"
      >
        {/* Minimal Fixed Top Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#23232c] bg-[#0e0e12]/95 px-5 py-3.5 backdrop-blur-md">
          <div className="min-w-0 truncate text-sm font-semibold tracking-tight text-[#ffffff]">
            {brand?.name ?? 'Brand'}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleSave(product.product_id)}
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
            genderContext={product.gender_context}
            compact
            selectedColor={activeColorLabel}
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
                  {formatProductPrice(product.price, product.currency, 'Check site')}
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
                <div className="mt-4 pt-4 border-t border-[#1e1e27]">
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
                      onSelectColor={setSelectedColor}
                      size="md"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Clean Recommended Size Card */}
            {resolved.bodyChart && bodyOutcome && (
              <div className="rounded-xl border border-[#23232c] bg-[#121217] p-4 sm:p-5">
                {bodyOutcome.status === 'matched' ? (
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs font-medium text-[#60a5fa]">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>Your recommended size</span>
                      </div>
                      <span className="font-display text-2xl font-bold tracking-tight text-[#ffffff]">
                        {bodyOutcome.recommended_size}
                      </span>
                    </div>

                    <p className="mt-2 text-xs leading-relaxed text-[#d4d4dc]">
                      {bodyOutcome.fit_summary}
                    </p>

                    {bodyOutcome.between_sizes_note && (
                      <p className="mt-2 text-xs font-medium leading-relaxed text-[#fbbf24]">
                        {bodyOutcome.between_sizes_note}
                      </p>
                    )}

                    {garmentGuidance && (
                      <p className="mt-2 text-xs leading-relaxed text-[#9c9cab]">
                        {garmentGuidance}
                      </p>
                    )}

                    <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-[#1f1f29] pt-3 text-xs">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={onOpenAiScan}
                          className="inline-flex items-center gap-1.5 font-semibold text-[#60a5fa] hover:text-[#93c5fd]"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          <span>Rescan</span>
                        </button>
                        <span className="text-[#3f3f4e]" aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={onOpenProfile}
                          className="font-medium text-[#a1a1aa] hover:text-[#ffffff]"
                        >
                          Edit measurements
                        </button>
                      </div>
                    </div>

                    {/* Compact Try-On Calibration Row */}
                    {bodyOutcome.recommended_size && profile && brand && (
                      <div className="mt-3 border-t border-[#1f1f29] pt-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-[#9c9cab]">
                            Tried {bodyOutcome.recommended_size} on?
                          </span>
                          <div className="flex items-center gap-1.5">
                            {(
                              [
                                { id: 'too_tight', label: 'Tight' },
                                { id: 'perfect', label: 'Perfect' },
                                { id: 'too_loose', label: 'Loose' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => {
                                  setRecordedOutcome(opt.id);
                                  onRecordFitFeedback(
                                    brand.name,
                                    product.title,
                                    product.category,
                                    bodyOutcome.recommended_size!,
                                    opt.id
                                  );
                                }}
                                className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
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
                      </div>
                    )}
                  </div>
                ) : (
                  <div>
                    <div className="flex items-start gap-2.5">
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#60a5fa]" />
                      <div className="flex-1">
                        <p className="text-sm font-semibold text-[#ffffff]">
                          {bodyOutcome.status === 'awaiting_profile'
                            ? 'Find your exact size in seconds'
                            : 'Outside verified chart range'}
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-[#a1a1aa]">
                          {bodyOutcome.status === 'abstained'
                            ? bodyOutcome.abstention_reason
                            : `Scan once with AI or enter your measurements to unlock your recommended ${brand?.name ?? 'brand'} size.`}
                        </p>
                        <div className="mt-3 flex flex-wrap items-center gap-2.5">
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
                            Enter manually
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Primary Direct Store CTA */}
            {safeProductUrl && (
              <a
                href={safeProductUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#ffffff] px-5 py-3.5 text-sm font-semibold text-[#09090b] transition-colors hover:bg-[#e4e4e7]"
              >
                <span>Shop on {brand?.name ?? 'Official Store'}</span>
                <ExternalLink className="h-4 w-4" />
              </a>
            )}

            {/* Progressive Disclosure Accordions for Size Chart & Flat-Lay Check */}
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
                      <span>Official {brand?.name} Size Chart</span>
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 text-[#7e7e8c] transition-transform duration-200 ${
                        showSizeChart ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {showSizeChart && (
                    <div className="pb-4 space-y-3">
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
                                <tr key={r.size_label} className={isRec ? 'bg-[#3b82f6]/15' : ''}>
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
                    <div className="pb-4 space-y-3">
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
