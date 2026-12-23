import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ExternalLink,
  Info,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { searchCatalogProducts } from '../lib/catalogSearch';
import {
  compareBodyProfileToChart,
  compareFlatGarmentWidth,
  formatMeasurementType,
  formatVerificationLabel,
  resolveChartsForProduct,
  sanitizeRetailerUrl,
} from '../lib/sizingEngine';
import { getStudioLookbookImage } from '../lib/studioLookbook';
import type { Brand, FitPreference, FitProfile, Measurement, Product, SizeChart } from '../types/fitnote';

interface VerifiedPilotSectionProps {
  products: Product[];
  brands: Brand[];
  charts: SizeChart[];
  measurements: Measurement[];
  profile: FitProfile | null;
}

export const VerifiedPilotSection: React.FC<VerifiedPilotSectionProps> = ({
  products,
  brands,
  charts,
  measurements,
  profile,
}) => {
  const brandById = useMemo(() => new Map(brands.map((b) => [b.brand_id, b])), [brands]);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [query, setQuery] = useState('');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [mode, setMode] = useState<'body' | 'flat'>('body');

  // Editable measurement inputs — pre-populated only if the user already saved a Fit Profile
  const [chestInput, setChestInput] = useState<string>(profile?.chest_cm ? String(profile.chest_cm) : '');
  const [waistInput, setWaistInput] = useState<string>(profile?.waist_cm ? String(profile.waist_cm) : '');
  const [hipsInput, setHipsInput] = useState<string>(profile?.hips_cm ? String(profile.hips_cm) : '');
  const [preference, setPreference] = useState<FitPreference>(profile?.preference ?? 'regular');
  const [widthInput, setWidthInput] = useState<string>('');

  useEffect(() => {
    if (profile?.chest_cm) setChestInput(String(profile.chest_cm));
    if (profile?.waist_cm) setWaistInput(String(profile.waist_cm));
    if (profile?.hips_cm) setHipsInput(String(profile.hips_cm));
    if (profile?.preference) setPreference(profile.preference);
  }, [profile]);

  const searchableEntries = useMemo(() => {
    return products
      .filter((p) => p.status === 'published')
      .map((product) => {
        const brand = brandById.get(product.brand_id);
        const resolved = resolveChartsForProduct(product, charts, measurements);
        return {
          product,
          brand,
          bodyChart: resolved.bodyChart,
          garmentChart: resolved.flatChart,
          searchHaystack: `${brand?.name ?? ''} ${product.title} ${product.category} ${product.fit_label ?? ''} ${product.gender_context ?? ''}`.toLowerCase(),
        };
      })
      .filter((entry) => Boolean(entry.bodyChart || entry.garmentChart));
  }, [products, charts, measurements, brandById]);

  const matchedSuggestions = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const wrapped = searchableEntries.map((entry) => ({
      ...entry,
      brandName: entry.brand?.name ?? '',
    }));
    return searchCatalogProducts(wrapped, trimmed).items.slice(0, 8);
  }, [query, searchableEntries]);

  const selectedEntry = useMemo(
    () =>
      selectedProductId
        ? searchableEntries.find((e) => e.product.product_id === selectedProductId) ?? null
        : null,
    [selectedProductId, searchableEntries]
  );

  const handleSelectEntry = (productId: string) => {
    const found = searchableEntries.find((e) => e.product.product_id === productId);
    if (!found) return;
    setSelectedProductId(productId);
    setQuery('');
    if (!found.bodyChart && found.garmentChart) {
      setMode('flat');
    } else {
      setMode('body');
    }
  };

  const handleChangeGarment = () => {
    setSelectedProductId(null);
    setQuery('');
    window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 40);
  };

  const parseNum = (s: string) => {
    const n = Number.parseFloat(s);
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  const candidateProfile = useMemo<FitProfile>(
    () => ({
      profile_id: 'on_demand_checker',
      name: profile?.name ?? '',
      department: profile?.department,
      chest_cm: parseNum(chestInput),
      waist_cm: parseNum(waistInput),
      hips_cm: parseNum(hipsInput),
      inseam_cm: profile?.inseam_cm ?? null,
      preference,
      updated_at: new Date().toISOString(),
      local_only_consent: true,
    }),
    [profile, chestInput, waistInput, hipsInput, preference]
  );

  const hasAnyBodyMeasurement = Boolean(
    candidateProfile.chest_cm || candidateProfile.waist_cm || candidateProfile.hips_cm
  );

  const bodyOutcome = useMemo(() => {
    if (!selectedEntry?.bodyChart || !hasAnyBodyMeasurement) return null;
    return compareBodyProfileToChart(
      selectedEntry.bodyChart,
      measurements,
      candidateProfile,
      selectedEntry.product.category
    );
  }, [selectedEntry, measurements, candidateProfile, hasAnyBodyMeasurement]);

  const flatOutcome = useMemo(() => {
    if (!selectedEntry?.garmentChart) return null;
    const w = parseNum(widthInput);
    if (!w) return null;
    return compareFlatGarmentWidth(selectedEntry.garmentChart, measurements, w);
  }, [selectedEntry, measurements, widthInput]);

  const activeChart =
    mode === 'flat' && selectedEntry?.garmentChart
      ? selectedEntry.garmentChart
      : selectedEntry?.bodyChart ?? selectedEntry?.garmentChart ?? null;

  const safeProductUrl = selectedEntry ? sanitizeRetailerUrl(selectedEntry.product.product_url) : null;
  const safeSourceUrl = activeChart ? sanitizeRetailerUrl(activeChart.source_url) : null;
  const previewSrc = selectedEntry
    ? selectedEntry.product.image_url || getStudioLookbookImage(selectedEntry.product)
    : '';

  return (
    <section id="pilot" className="border-t border-[#1e1e26] bg-[#09090b] py-16">
      <div className="mx-auto max-w-6xl px-6">
        <div className="max-w-2xl">
          <p className="font-mono text-xs font-medium uppercase tracking-[0.14em] text-[#60a5fa]">
            On-Demand Size Lookup
          </p>
          <h2 className="mt-2 font-display text-[2rem] font-semibold leading-[1.1] tracking-[-0.025em] text-white sm:text-[2.35rem]">
            Check a specific garment.
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#a1a1aa]">
            Type a brand or clothing item below whenever you want to inspect its verified size table and compare your measurements directly.
          </p>
        </div>

        <div className="mt-6 rounded-xl border border-[#23232c] bg-[#121217] p-5 sm:p-6">
          {/* Blank-first search bar when no garment is chosen yet */}
          {!selectedEntry ? (
            <div>
              <label htmlFor="on-demand-garment-search" className="sr-only">
                Search brand or clothing item to check size
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71717a]" />
                <input
                  ref={searchInputRef}
                  id="on-demand-garment-search"
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Type a brand or piece — e.g. Subdued crop top, Brandy Melville Skylar, White Fox hoodie, Uniqlo cargo…"
                  className="h-12 w-full rounded-lg border border-[#272732] bg-[#0e0e13] pl-10 pr-10 text-sm text-white placeholder-[#71717a] transition-colors focus:border-[#60a5fa] focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-[#71717a] hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {query.trim().length > 0 && (
                <div className="mt-3">
                  {matchedSuggestions.length > 0 ? (
                    <ul className="divide-y divide-[#1e1e26] overflow-hidden rounded-lg border border-[#23232c] bg-[#0e0e13]">
                      {matchedSuggestions.map(({ product, brand }) => (
                        <li key={product.product_id}>
                          <button
                            type="button"
                            onClick={() => handleSelectEntry(product.product_id)}
                            className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors hover:bg-[#16161f]"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <img
                                src={product.image_url || getStudioLookbookImage(product)}
                                alt={product.title}
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  const fallback = getStudioLookbookImage(product);
                                  if (e.currentTarget.src !== fallback) {
                                    e.currentTarget.src = fallback;
                                  }
                                }}
                                className="h-14 w-11 shrink-0 rounded-md border border-[#23232c] bg-[#F5F5F4] object-cover object-top"
                              />
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-white">
                                  {product.title}
                                </p>
                                <p className="truncate text-xs text-[#a1a1aa]">
                                  {brand?.name ?? 'Brand'} · {product.gender_context ?? 'Unisex'} · {product.category}
                                  {product.fit_label ? ` · ${product.fit_label}` : ''}
                                </p>
                              </div>
                            </div>
                            <span className="shrink-0 font-mono text-xs font-medium text-[#60a5fa]">
                              Check fit →
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="rounded-lg border border-[#23232c] bg-[#0e0e13] px-4 py-3 text-xs text-[#a1a1aa]">
                      No verified garments matched &ldquo;{query.trim()}&rdquo;. Try searching by brand (Uniqlo, Cotton On, Zara, Adidas, Benjamin Barker) or piece type (slim tee, polo, cargo, skirt, shorts).
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : (
            /* Selected Garment Active Check View */
            <div>
              {/* Selected Garment Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#23232c] pb-5">
                <div className="flex items-center gap-4">
                  <div className="h-20 w-16 shrink-0 overflow-hidden rounded-lg border border-[#23232c] bg-[#F5F5F4]">
                    <img
                      src={previewSrc}
                      alt={selectedEntry.product.title}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        const fallback = getStudioLookbookImage(selectedEntry.product);
                        if (e.currentTarget.src !== fallback) {
                          e.currentTarget.src = fallback;
                        }
                      }}
                      className="h-full w-full object-cover object-top"
                    />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#a1a1aa]">
                      <span className="font-semibold text-white">{selectedEntry.brand?.name}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {selectedEntry.product.external_product_id}
                      </span>
                      {activeChart && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{formatMeasurementType(activeChart.measurement_type)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-[#34d399]">
                            {formatVerificationLabel(activeChart.verification_status)}
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-1 font-display text-xl font-semibold tracking-[-0.02em] text-white sm:text-2xl">
                      {selectedEntry.product.title}
                    </h3>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {selectedEntry.bodyChart && selectedEntry.garmentChart && (
                    <div className="inline-flex rounded-md border border-[#23232c] bg-[#0e0e13] p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setMode('body')}
                        className={`rounded px-3 py-1.5 font-medium transition-colors ${
                          mode === 'body'
                            ? 'bg-white text-[#09090b]'
                            : 'text-[#a1a1aa] hover:text-white'
                        }`}
                      >
                        Body Profile
                      </button>
                      <button
                        type="button"
                        onClick={() => setMode('flat')}
                        className={`rounded px-3 py-1.5 font-medium transition-colors ${
                          mode === 'flat'
                            ? 'bg-white text-[#09090b]'
                            : 'text-[#a1a1aa] hover:text-white'
                        }`}
                      >
                        Flat Garment
                      </button>
                    </div>
                  )}

                  {safeProductUrl && (
                    <a
                      href={safeProductUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md bg-white px-3.5 py-2 text-xs font-semibold text-[#09090b] transition-colors hover:bg-[#e4e4e7]"
                    >
                      <span>Shop on {selectedEntry.brand?.name ?? 'Store'}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>

              {/* Measurement Inputs */}
              {mode === 'body' && selectedEntry.bodyChart ? (
                <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <label className="flex flex-col gap-1 text-xs font-medium text-[#d4d4d8]">
                    <span>Bust / Chest (cm)</span>
                    <input
                      type="number"
                      min={50}
                      max={150}
                      step={0.5}
                      value={chestInput}
                      onChange={(e) => setChestInput(e.target.value)}
                      placeholder="e.g. 96"
                      className="h-10 rounded-md border border-[#23232c] bg-[#0e0e13] px-3 font-mono text-sm text-white tabular-nums placeholder-[#52525b] focus:border-[#60a5fa] focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium text-[#d4d4d8]">
                    <span>Waist (cm)</span>
                    <input
                      type="number"
                      min={45}
                      max={140}
                      step={0.5}
                      value={waistInput}
                      onChange={(e) => setWaistInput(e.target.value)}
                      placeholder="e.g. 80"
                      className="h-10 rounded-md border border-[#23232c] bg-[#0e0e13] px-3 font-mono text-sm text-white tabular-nums placeholder-[#52525b] focus:border-[#60a5fa] focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium text-[#d4d4d8]">
                    <span>Hips (cm)</span>
                    <input
                      type="number"
                      min={60}
                      max={160}
                      step={0.5}
                      value={hipsInput}
                      onChange={(e) => setHipsInput(e.target.value)}
                      placeholder="Optional"
                      className="h-10 rounded-md border border-[#23232c] bg-[#0e0e13] px-3 font-mono text-sm text-white tabular-nums placeholder-[#52525b] focus:border-[#60a5fa] focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium text-[#d4d4d8]">
                    <span>Fit preference</span>
                    <select
                      value={preference}
                      onChange={(e) => setPreference(e.target.value as FitPreference)}
                      className="h-10 rounded-md border border-[#23232c] bg-[#0e0e13] px-3 text-sm text-white focus:border-[#60a5fa] focus:outline-none"
                    >
                      <option value="fitted">Fitted</option>
                      <option value="regular">Regular</option>
                      <option value="relaxed">Relaxed</option>
                      <option value="oversized">Oversized</option>
                    </select>
                  </label>
                </div>
              ) : selectedEntry.garmentChart ? (
                <div className="mt-5 max-w-md">
                  <label className="flex flex-col gap-1 text-xs font-medium text-[#d4d4d8]">
                    <span>Your garment&apos;s flat chest width (cm, armpit-to-armpit)</span>
                    <input
                      type="number"
                      min={20}
                      max={100}
                      step={0.5}
                      value={widthInput}
                      onChange={(e) => setWidthInput(e.target.value)}
                      placeholder="e.g. 52"
                      className="h-10 rounded-md border border-[#23232c] bg-[#0e0e13] px-3 font-mono text-sm text-white tabular-nums placeholder-[#52525b] focus:border-[#60a5fa] focus:outline-none"
                    />
                  </label>
                </div>
              ) : null}

              {/* Prompt if user hasn't entered measurements yet */}
              {mode === 'body' && !hasAnyBodyMeasurement && (
                <p className="mt-4 rounded-lg border border-[#23232c] bg-[#0e0e13] px-4 py-3 text-xs text-[#a1a1aa]">
                  Enter your chest, waist, or hip measurements above (or run AI Fit Scan) to compute your exact size on this garment.
                </p>
              )}

              {mode === 'flat' && !parseNum(widthInput) && (
                <p className="mt-4 rounded-lg border border-[#23232c] bg-[#0e0e13] px-4 py-3 text-xs text-[#a1a1aa]">
                  Lay a favourite similar top flat, measure armpit-to-armpit in cm, and enter it above to see the closest size.
                </p>
              )}

              {/* BODY OUTCOME */}
              {mode === 'body' && bodyOutcome && (
                <>
                  {bodyOutcome.status === 'matched' && (
                    <div className="mt-5 rounded-lg border border-[#3b82f6]/35 bg-[#3b82f6]/10 p-4">
                      <div className="flex items-start gap-3">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#60a5fa]" />
                        <div>
                          <p className="text-sm font-semibold text-white">
                            Recommended size:{' '}
                            <span className="font-mono text-[#60a5fa]">
                              {bodyOutcome.recommended_size}
                            </span>
                          </p>
                          <p className="mt-0.5 text-xs text-[#d4d4d8]">{bodyOutcome.fit_summary}</p>
                          {bodyOutcome.between_sizes_note && (
                            <p className="mt-1.5 text-xs font-medium text-[#fbbf24]">
                              {bodyOutcome.between_sizes_note}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {bodyOutcome.status === 'abstained' && (
                    <div className="mt-5 rounded-lg border border-[#f59e0b]/35 bg-[#f59e0b]/10 p-4">
                      <div className="flex items-start gap-3">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#fbbf24]" />
                        <div>
                          <p className="text-sm font-semibold text-white">
                            Comparison abstained
                          </p>
                          <p className="mt-0.5 text-xs leading-relaxed text-[#fcd34d]">
                            {bodyOutcome.abstention_reason}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {bodyOutcome.rows.length > 0 && (
                    <div className="mt-5 overflow-x-auto rounded-lg border border-[#23232c]">
                      <table className="w-full border-collapse text-left text-sm">
                        <thead>
                          <tr className="border-b border-[#23232c] bg-[#0e0e13] text-xs font-medium text-[#a1a1aa]">
                            <th className="px-3.5 py-2.5">Official Size</th>
                            {bodyOutcome.rows.some((r) => r.chest_cm !== null) && (
                              <th className="px-3.5 py-2.5">Bust / Chest</th>
                            )}
                            {bodyOutcome.rows.some((r) => r.waist_cm !== null) && (
                              <th className="px-3.5 py-2.5">Waist</th>
                            )}
                            {bodyOutcome.rows.some((r) => r.hips_cm !== null) && (
                              <th className="px-3.5 py-2.5">Hips</th>
                            )}
                            <th className="px-3.5 py-2.5">Avg. Gap</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1e1e26]">
                          {bodyOutcome.rows.map((row) => {
                            const isBest =
                              bodyOutcome.status === 'matched' &&
                              bodyOutcome.recommended_size === row.size_label;
                            return (
                              <tr
                                key={row.size_label}
                                className={isBest ? 'bg-[#3b82f6]/12 font-medium' : 'bg-[#121217]'}
                              >
                                <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-xs font-semibold text-white">
                                  {row.size_label}
                                  {isBest && (
                                    <span className="ml-2 font-sans text-[11px] font-semibold text-[#60a5fa]">
                                      Best match
                                    </span>
                                  )}
                                </td>
                                {bodyOutcome.rows.some((r) => r.chest_cm !== null) && (
                                  <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-xs text-[#e4e4e7] tabular-nums">
                                    {row.chest_range ?? (row.chest_cm ? `${row.chest_cm.toFixed(1)} cm` : '—')}
                                    {row.chest_delta_cm !== null && (
                                      <span className="ml-1.5 text-[#71717a]">
                                        ({row.chest_delta_cm >= 0 ? '+' : ''}
                                        {row.chest_delta_cm.toFixed(1)})
                                      </span>
                                    )}
                                  </td>
                                )}
                                {bodyOutcome.rows.some((r) => r.waist_cm !== null) && (
                                  <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-xs text-[#e4e4e7] tabular-nums">
                                    {row.waist_range ?? (row.waist_cm ? `${row.waist_cm.toFixed(1)} cm` : '—')}
                                    {row.waist_delta_cm !== null && (
                                      <span className="ml-1.5 text-[#71717a]">
                                        ({row.waist_delta_cm >= 0 ? '+' : ''}
                                        {row.waist_delta_cm.toFixed(1)})
                                      </span>
                                    )}
                                  </td>
                                )}
                                {bodyOutcome.rows.some((r) => r.hips_cm !== null) && (
                                  <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-xs text-[#e4e4e7] tabular-nums">
                                    {row.hips_range ?? (row.hips_cm ? `${row.hips_cm.toFixed(1)} cm` : '—')}
                                    {row.hips_delta_cm !== null && (
                                      <span className="ml-1.5 text-[#71717a]">
                                        ({row.hips_delta_cm >= 0 ? '+' : ''}
                                        {row.hips_delta_cm.toFixed(1)})
                                      </span>
                                    )}
                                  </td>
                                )}
                                <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-xs tabular-nums">
                                  {row.composite_gap_cm !== null ? (
                                    <span className={isBest ? 'font-semibold text-[#60a5fa]' : 'text-[#a1a1aa]'}>
                                      ±{row.composite_gap_cm.toFixed(1)} cm
                                    </span>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}

              {/* FLAT GARMENT OUTCOME */}
              {mode === 'flat' && flatOutcome && (
                <>
                  {flatOutcome.status === 'matched' && (
                    <div className="mt-5 rounded-lg border border-[#3b82f6]/35 bg-[#3b82f6]/10 p-4">
                      <div className="flex items-start gap-3">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#60a5fa]" />
                        <div>
                          <p className="text-sm font-semibold text-white">
                            Closest flat-width match:{' '}
                            <span className="font-mono text-[#60a5fa]">
                              Size {flatOutcome.closest_size}
                            </span>
                          </p>
                          <p className="mt-0.5 text-xs text-[#d4d4d8]">{flatOutcome.fit_note}</p>
                        </div>
                      </div>
                    </div>
                  )}

                  {flatOutcome.status === 'abstained' && (
                    <div className="mt-5 rounded-lg border border-[#f59e0b]/35 bg-[#f59e0b]/10 p-4">
                      <div className="flex items-start gap-3">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#fbbf24]" />
                        <div>
                          <p className="text-sm font-semibold text-white">Comparison abstained</p>
                          <p className="mt-0.5 text-xs leading-relaxed text-[#fcd34d]">
                            {flatOutcome.abstention_reason}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {flatOutcome.approximation_disclosure && (
                    <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-[#23232c] bg-[#0e0e13] px-4 py-2.5 text-xs text-[#a1a1aa]">
                      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#60a5fa]" />
                      <span>{flatOutcome.approximation_disclosure}</span>
                    </div>
                  )}

                  {flatOutcome.rows.length > 0 && (
                    <div className="mt-5 overflow-x-auto rounded-lg border border-[#23232c]">
                      <table className="w-full border-collapse text-left text-sm">
                        <thead>
                          <tr className="border-b border-[#23232c] bg-[#0e0e13] text-xs font-medium text-[#a1a1aa]">
                            <th className="px-3.5 py-2.5">Retailer Size</th>
                            <th className="px-3.5 py-2.5">Published Value</th>
                            <th className="px-3.5 py-2.5">Comparable Flat Width</th>
                            <th className="px-3.5 py-2.5">Delta</th>
                            <th className="px-3.5 py-2.5">Other Specs</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1e1e26]">
                          {flatOutcome.rows.map((row) => {
                            const isBest =
                              flatOutcome.status === 'matched' &&
                              flatOutcome.closest_size === row.size_label;
                            const secondaryEntries = Object.entries(row.secondary_metrics);
                            return (
                              <tr
                                key={row.size_label}
                                className={isBest ? 'bg-[#3b82f6]/12 font-medium' : 'bg-[#121217]'}
                              >
                                <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-xs font-semibold text-white">
                                  {row.size_label}
                                  {isBest && (
                                    <span className="ml-2 font-sans text-[11px] font-semibold text-[#60a5fa]">
                                      Closest
                                    </span>
                                  )}
                                </td>
                                <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-xs text-[#a1a1aa] tabular-nums">
                                  {row.raw_value.toFixed(1)} {row.raw_unit}
                                </td>
                                <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-xs text-white tabular-nums">
                                  {row.comparable_flat_cm.toFixed(1)} cm
                                </td>
                                <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-xs tabular-nums">
                                  {row.delta_cm === null ? (
                                    '—'
                                  ) : (
                                    <span
                                      className={
                                        Math.abs(row.delta_cm) <= 1.5
                                          ? 'font-semibold text-[#60a5fa]'
                                          : 'text-[#a1a1aa]'
                                      }
                                    >
                                      {row.delta_cm >= 0 ? '+' : ''}
                                      {row.delta_cm.toFixed(1)} cm
                                    </span>
                                  )}
                                </td>
                                <td className="whitespace-nowrap px-3.5 py-2.5 text-xs text-[#a1a1aa] tabular-nums">
                                  {secondaryEntries.length > 0
                                    ? secondaryEntries.map(([k, v]) => `${k}: ${v}`).join(' · ')
                                    : '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}

              {/* Bottom Footer: Option at the end to change garment + official guide link */}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#23232c] pt-4 text-xs">
                <div className="flex flex-wrap items-center gap-3 text-[#71717a]">
                  {activeChart && (
                    <span>
                      Verified {activeChart.source_checked_at} · {activeChart.reviewer}
                    </span>
                  )}
                  {safeSourceUrl && (
                    <a
                      href={safeSourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#60a5fa] underline underline-offset-4 hover:text-white"
                    >
                      <span>Official brand guide</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleChangeGarment}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#272732] bg-[#16161d] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:border-[#60a5fa]"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-[#60a5fa]" />
                  <span>Change garment</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
