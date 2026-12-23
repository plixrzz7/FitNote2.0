import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Check, SlidersHorizontal } from 'lucide-react';
import {
  compareBodyProfileToChart,
  resolveChartsForProduct,
} from '../lib/sizingEngine';
import type { Brand, FitProfile, Measurement, Product, SizeChart } from '../types/fitnote';

interface HeroFitTranslatorProps {
  products: Product[];
  brands: Brand[];
  charts: SizeChart[];
  measurements: Measurement[];
  profile: FitProfile | null;
  onSelectProduct: (product: Product) => void;
  onQuickSaveProfile: (profile: FitProfile) => void;
}

/**
 * Calm atelier-grade cross-brand fit preview card.
 * Displays live matched sizes across 4 everyday brands on sunlit ivory paper,
 * with an expandable slider drawer to test measurements without visual clutter.
 */
export const HeroFitTranslator: React.FC<HeroFitTranslatorProps> = ({
  products,
  brands,
  charts,
  measurements,
  profile,
  onSelectProduct,
  onQuickSaveProfile,
}) => {
  const [genderView, setGenderView] = useState<'Women' | 'Men'>(
    profile?.department === 'Men' ? 'Men' : 'Women'
  );
  const [chestCm, setChestCm] = useState<number>(profile?.chest_cm ?? 88);
  const [waistCm, setWaistCm] = useState<number>(profile?.waist_cm ?? 70);
  const [hipsCm, setHipsCm] = useState<number>(profile?.hips_cm ?? 95);
  const [showSliders, setShowSliders] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    if (profile?.department === 'Men' || profile?.department === 'Women') {
      setGenderView(profile.department);
    }
    if (profile?.chest_cm) setChestCm(profile.chest_cm);
    if (profile?.waist_cm) setWaistCm(profile.waist_cm);
    if (profile?.hips_cm) setHipsCm(profile.hips_cm);
  }, [profile]);

  const brandById = useMemo(() => new Map(brands.map((b) => [b.brand_id, b.name])), [brands]);

  const tempProfile = useMemo<FitProfile>(
    () => ({
      profile_id: profile?.profile_id ?? 'hero_preview',
      name: profile?.name ?? '',
      department: genderView,
      chest_cm: chestCm,
      waist_cm: waistCm,
      hips_cm: hipsCm,
      inseam_cm: profile?.inseam_cm ?? null,
      preference: profile?.preference ?? 'regular',
      updated_at: new Date().toISOString(),
      local_only_consent: true,
    }),
    [profile, genderView, chestCm, waistCm, hipsCm]
  );

  const translatedBrands = useMemo(() => {
    const published = products.filter((p) => p.status === 'published');
    const desiredBrandIds =
      genderView === 'Women'
        ? ['brand_uniqlo', 'brand_cotton_on', 'brand_ttr', 'brand_levis']
        : ['brand_uniqlo', 'brand_cotton_on', 'brand_nike', 'brand_benjamin_barker'];

    const picked: Product[] = [];
    for (const brandId of desiredBrandIds) {
      const exact = published.find(
        (p) => p.brand_id === brandId && p.gender_context === genderView && p.category === 'Tops'
      );
      const deptFallback = published.find(
        (p) => p.brand_id === brandId && p.gender_context === genderView
      );
      const unisexFallback = published.find(
        (p) => p.brand_id === brandId && p.gender_context === 'Unisex'
      );
      const chosen = exact ?? deptFallback ?? unisexFallback;
      if (chosen) picked.push(chosen);
    }

    return picked.map((product) => {
      const resolved = resolveChartsForProduct(product, charts, measurements);
      const outcome = compareBodyProfileToChart(
        resolved.bodyChart,
        measurements,
        tempProfile,
        product.category
      );
      return {
        product,
        brandName: brandById.get(product.brand_id) ?? 'Brand',
        outcome,
      };
    });
  }, [products, charts, measurements, brandById, tempProfile, genderView]);

  const handleGenderSwitch = (nextGender: 'Women' | 'Men') => {
    setGenderView(nextGender);
    if (!profile?.chest_cm) {
      if (nextGender === 'Men') {
        setChestCm(94);
        setWaistCm(79);
        setHipsCm(90);
      } else {
        setChestCm(86);
        setWaistCm(68);
        setHipsCm(94);
      }
    }
  };

  const handleSaveToProfile = () => {
    onQuickSaveProfile({
      ...tempProfile,
      profile_id: profile?.profile_id ?? `local_${Date.now().toString(36)}`,
      updated_at: new Date().toISOString(),
    });
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 2000);
  };

  const hasSavedProfile = Boolean(profile?.chest_cm || profile?.waist_cm);

  return (
    <div className="flex h-full flex-col justify-between rounded-xl border border-[#23232c] bg-[#121217] p-6 text-[#f5f5f7]">
      <div>
        {/* Card Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#23232c] pb-4">
          <div>
            <h2 className="font-display text-xl font-semibold tracking-[-0.02em] text-[#ffffff]">
              {hasSavedProfile && profile?.name ? `${profile.name}'s Fit Card` : 'Cross-Brand Preview'}
            </h2>
            <p className="mt-0.5 text-xs text-[#7e7e8c]">
              Live size translation across audited charts
            </p>
          </div>
          <div className="inline-flex shrink-0 rounded-lg border border-[#23232c] bg-[#09090b] p-0.5 text-xs">
            {(['Men', 'Women'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => handleGenderSwitch(g)}
                className={`whitespace-nowrap rounded-md px-3 py-1 font-medium transition-colors ${
                  genderView === g
                    ? 'bg-[#ffffff] text-[#09090b]'
                    : 'text-[#a1a1aa] hover:text-[#ffffff]'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>

        {/* Single-Line Measurement Summary + Test Toggle */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[#a1a1aa] tabular-nums">
            <span>
              {genderView === 'Men' ? 'Chest' : 'Bust'}{' '}
              <strong className="font-mono font-medium text-[#ffffff]">{chestCm}</strong>
            </span>
            <span className="text-[#343442]" aria-hidden="true">·</span>
            <span>
              Waist <strong className="font-mono font-medium text-[#ffffff]">{waistCm}</strong>
            </span>
            <span className="text-[#343442]" aria-hidden="true">·</span>
            <span>
              Hips <strong className="font-mono font-medium text-[#ffffff]">{hipsCm} cm</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowSliders((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#60a5fa] transition-colors hover:text-[#93c5fd]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>{showSliders ? 'Done' : 'Test numbers'}</span>
          </button>
        </div>

        {/* Optional Sliders */}
        {showSliders && (
          <div className="mt-4 space-y-3 border-y border-[#23232c] py-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <label className="block">
                <div className="flex items-center justify-between text-[11px] text-[#a1a1aa]">
                  <span>{genderView === 'Men' ? 'Chest' : 'Bust'}</span>
                  <span className="font-mono font-medium text-[#60a5fa] tabular-nums">{chestCm} cm</span>
                </div>
                <input
                  type="range"
                  aria-label="Chest or bust circumference in cm"
                  min={70}
                  max={124}
                  step={1}
                  value={chestCm}
                  onChange={(e) => setChestCm(Number(e.target.value))}
                  className="mt-1.5 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[#23232c] accent-[#60a5fa]"
                />
              </label>
              <label className="block">
                <div className="flex items-center justify-between text-[11px] text-[#a1a1aa]">
                  <span>Waist</span>
                  <span className="font-mono font-medium text-[#60a5fa] tabular-nums">{waistCm} cm</span>
                </div>
                <input
                  type="range"
                  aria-label="Waist circumference in cm"
                  min={54}
                  max={112}
                  step={1}
                  value={waistCm}
                  onChange={(e) => setWaistCm(Number(e.target.value))}
                  className="mt-1.5 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[#23232c] accent-[#60a5fa]"
                />
              </label>
              <label className="block">
                <div className="flex items-center justify-between text-[11px] text-[#a1a1aa]">
                  <span>Hips</span>
                  <span className="font-mono font-medium text-[#60a5fa] tabular-nums">{hipsCm} cm</span>
                </div>
                <input
                  type="range"
                  aria-label="Hips circumference in cm"
                  min={74}
                  max={124}
                  step={1}
                  value={hipsCm}
                  onChange={(e) => setHipsCm(Number(e.target.value))}
                  className="mt-1.5 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[#23232c] accent-[#60a5fa]"
                />
              </label>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSaveToProfile}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#ffffff] px-3.5 py-1.5 text-xs font-semibold text-[#09090b] transition-colors hover:bg-[#e4e4e7]"
              >
                {justSaved ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#2563eb]" />
                    <span>Saved to profile</span>
                  </>
                ) : (
                  <span>Save these measurements</span>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Hairline Brand Matrix */}
        <div className="mt-4 divide-y divide-[#1f1f27] border-t border-[#1f1f27]">
          {translatedBrands.map(({ product, brandName, outcome }) => {
            const isMatched = outcome.status === 'matched' && Boolean(outcome.recommended_size);
            return (
              <button
                key={product.product_id}
                type="button"
                onClick={() => onSelectProduct(product)}
                className="group flex w-full items-center justify-between gap-4 py-3.5 text-left transition-colors"
              >
                <div className="min-w-0">
                  <span className="text-[14px] font-medium text-[#f5f5f7] transition-colors group-hover:text-[#60a5fa]">
                    {brandName}
                  </span>
                  <span className="ml-2 text-xs text-[#7e7e8c]">Tops</span>
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  {isMatched ? (
                    <span className="font-mono text-[15px] font-semibold text-[#60a5fa] tabular-nums">
                      Size {outcome.recommended_size}
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-[#fbbf24]">Outside range</span>
                  )}
                  <ArrowUpRight className="h-4 w-4 text-[#52525e] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#ffffff]" />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <p className="mt-4 text-xs text-[#7e7e8c]">
        Select any label above to inspect its verified size chart.
      </p>
    </div>
  );
};
