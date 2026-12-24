import {
  type BrandOffsetPrior,
  fitProfileToMeasurementLock,
  type MeasurementLock,
  STARTER_BRAND_OFFSET_WEIGHTS,
} from './seedFitBaselines.ts';
import type {
  FitOutcomeLedgerEntry,
  FitProfile,
  ShopperDepartment,
} from '../types/fitnote.ts';

export const CORE_SEA_AU_BRANDS = ['Uniqlo', 'Zara', 'H&M', 'Cotton On'] as const;

export interface DynamicBrandOffsetState {
  byBrandKey: Record<
    string,
    {
      topsChestDeltaCm: number;
      topsWaistDeltaCm: number;
      bottomsWaistDeltaCm: number;
      bottomsHipsDeltaCm: number;
      sampleCount: number;
      returnCount: number;
      perfectCount: number;
    }
  >;
  totalFeedbackCount: number;
}

export interface BrandSizeEquivalentItem {
  brand: string;
  size: string;
  system: BrandOffsetPrior['sizingSystem'];
  offsetVsAnchorChestCm: number;
  offsetVsAnchorWaistCm: number;
  sampleCount: number;
}

export interface CrossBrandEquivalentResult {
  summary: string;
  anchorBrand: string;
  anchorSize: string;
  equivalents: BrandSizeEquivalentItem[];
  coreBrandNotes: string;
}

export interface TranslatedBrandMatrix {
  category: 'tops' | 'bottoms';
  headline: string;
  brands: Array<{
    brand: (typeof CORE_SEA_AU_BRANDS)[number];
    size: string;
    system: BrandOffsetPrior['sizingSystem'];
    chestOffsetVsUniqloCm: number;
    waistOffsetVsUniqloCm: number;
    note: string;
    feedbackSamples: number;
  }>;
}

const STANDARD_SIZE_LADDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL'] as const;
const LADDER_STEP_CM = {
  topsChest: 5.5,
  bottomsWaist: 4.5,
};

function normalizeBrandKey(name: string): string {
  const lower = name.trim().toLowerCase();
  if (lower === 'h & m' || lower === 'hm') return 'h&m';
  if (lower.startsWith('uniqlo')) return 'uniqlo';
  if (lower.startsWith('zara')) return 'zara';
  if (lower === 'cotton on') return 'cotton on';
  return lower;
}

function isLowerBodyCategory(category: string): boolean {
  const c = category.trim().toLowerCase();
  return (
    c === 'trousers' ||
    c === 'shorts' ||
    c === 'skirts' ||
    c === 'bottoms' ||
    c === 'pants' ||
    c === 'jeans' ||
    c === 'denim'
  );
}

function findPrior(brandName: string): BrandOffsetPrior | undefined {
  const key = normalizeBrandKey(brandName);
  return STARTER_BRAND_OFFSET_WEIGHTS.find((b) => b.brandKey === key);
}

/**
 * Computes bounded, feedback-adjusted brand sizing offsets from anonymized fit outcomes
 * submitted in the app. Positive outcome shift means the brand runs larger than starter prior;
 * negative means the brand runs smaller (so future users get nudged toward the safer size).
 */
export function applyFeedbackCalibration(
  feedbackLedger: FitOutcomeLedgerEntry[]
): DynamicBrandOffsetState {
  const buckets = new Map<
    string,
    {
      topsSum: number;
      topsN: number;
      bottomsSum: number;
      bottomsN: number;
      returnCount: number;
      perfectCount: number;
      sampleCount: number;
    }
  >();

  for (const entry of feedbackLedger) {
    const key = normalizeBrandKey(entry.brand);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        topsSum: 0,
        topsN: 0,
        bottomsSum: 0,
        bottomsN: 0,
        returnCount: 0,
        perfectCount: 0,
        sampleCount: 0,
      };
      buckets.set(key, bucket);
    }

    bucket.sampleCount += 1;

    let cmSignal = 0;
    if (entry.fit_outcome === 'fits_small') {
      cmSignal = -2.4;
    } else if (entry.fit_outcome === 'fits_large') {
      cmSignal = 2.4;
    } else if (entry.fit_outcome === 'returned') {
      cmSignal = -0.6;
      bucket.returnCount += 1;
    } else if (entry.fit_outcome === 'perfect_fit') {
      cmSignal = 0;
      bucket.perfectCount += 1;
    }

    if (isLowerBodyCategory(entry.category)) {
      bucket.bottomsSum += cmSignal;
      bucket.bottomsN += 1;
    } else {
      bucket.topsSum += cmSignal;
      bucket.topsN += 1;
    }
  }

  const byBrandKey: DynamicBrandOffsetState['byBrandKey'] = {};
  const clamp = (v: number, lim = 5.5) => Math.max(-lim, Math.min(lim, Math.round(v * 10) / 10));

  for (const [key, b] of buckets.entries()) {
    const topsDamp = b.topsN > 0 ? b.topsN / (b.topsN + 3) : 0;
    const bottomsDamp = b.bottomsN > 0 ? b.bottomsN / (b.bottomsN + 3) : 0;
    const topsDelta = b.topsN > 0 ? clamp((b.topsSum / b.topsN) * topsDamp * 1.45) : 0;
    const bottomsDelta = b.bottomsN > 0 ? clamp((b.bottomsSum / b.bottomsN) * bottomsDamp * 1.45) : 0;

    byBrandKey[key] = {
      topsChestDeltaCm: topsDelta,
      topsWaistDeltaCm: clamp(topsDelta * 0.8),
      bottomsWaistDeltaCm: bottomsDelta,
      bottomsHipsDeltaCm: clamp(bottomsDelta * 0.9),
      sampleCount: b.sampleCount,
      returnCount: b.returnCount,
      perfectCount: b.perfectCount,
    };
  }

  return {
    byBrandKey,
    totalFeedbackCount: feedbackLedger.length,
  };
}

/**
 * Returns the effective sizing offset (cm relative to Uniqlo SEA neutral baseline) for a
 * given brand, category, and department, layering in any calibrated feedback ledger shifts.
 */
export function getBrandOffset(
  brandName: string,
  category: string,
  department: ShopperDepartment | undefined,
  dynamicOffsets?: DynamicBrandOffsetState
): {
  chestOffsetCm: number;
  waistOffsetCm: number;
  hipsOffsetCm: number;
  shoulderOffsetCm: number;
  sizingSystem: BrandOffsetPrior['sizingSystem'];
  sampleCount: number;
  notes: string;
} {
  const key = normalizeBrandKey(brandName);
  const prior = findPrior(brandName);
  const deptKey = department === 'Women' ? 'women' : 'men';
  const lower = isLowerBodyCategory(category);
  const dyn = dynamicOffsets?.byBrandKey[key];

  if (!prior) {
    return {
      chestOffsetCm: lower ? 0 : (dyn?.topsChestDeltaCm ?? 0),
      waistOffsetCm: lower ? (dyn?.bottomsWaistDeltaCm ?? 0) : (dyn?.topsWaistDeltaCm ?? 0),
      hipsOffsetCm: lower ? (dyn?.bottomsHipsDeltaCm ?? 0) : 0,
      shoulderOffsetCm: 0,
      sizingSystem: 'Global',
      sampleCount: dyn?.sampleCount ?? 0,
      notes: 'Uses official brand chart as baseline (no Asian/Western prior shift).',
    };
  }

  const tops = prior.tops[deptKey];
  const bottoms = prior.bottoms[deptKey];

  return {
    chestOffsetCm: Math.round((tops.chest_cm + (dyn?.topsChestDeltaCm ?? 0)) * 10) / 10,
    waistOffsetCm:
      Math.round(
        ((lower ? bottoms.waist_cm : tops.waist_cm) +
          (lower ? (dyn?.bottomsWaistDeltaCm ?? 0) : (dyn?.topsWaistDeltaCm ?? 0))) *
          10
      ) / 10,
    hipsOffsetCm: Math.round((bottoms.hips_cm + (dyn?.bottomsHipsDeltaCm ?? 0)) * 10) / 10,
    shoulderOffsetCm: tops.shoulder_cm,
    sizingSystem: prior.sizingSystem,
    sampleCount: dyn?.sampleCount ?? 0,
    notes: prior.notes,
  };
}

function normalizeLetterSize(rawSize: string): (typeof STANDARD_SIZE_LADDER)[number] | null {
  const clean = rawSize.trim().toUpperCase().split(/[\s(/]/)[0];
  if (clean === '2XS') return 'XXS';
  if (clean === '2XL' || clean === 'XXL') return 'XXL';
  const found = STANDARD_SIZE_LADDER.find((s) => s === clean);
  return found ?? null;
}

function shiftLetterSize(
  baseSize: (typeof STANDARD_SIZE_LADDER)[number],
  steps: number
): (typeof STANDARD_SIZE_LADDER)[number] {
  const idx = STANDARD_SIZE_LADDER.indexOf(baseSize);
  if (idx === -1) return baseSize;
  const nextIdx = Math.max(0, Math.min(STANDARD_SIZE_LADDER.length - 1, idx + steps));
  return STANDARD_SIZE_LADDER[nextIdx];
}

/**
 * Translates an ISO 8559 MeasurementLock (or FitProfile) directly into normalized sizes across
 * Zara, H&M, Cotton On, and Uniqlo for Tops or Bottoms, accounting for Asian vs. Western
 * offsets and any dynamic local feedback calibration.
 */
export function translateSizeAcrossBrands(
  lockOrProfile: MeasurementLock | FitProfile,
  category: 'tops' | 'bottoms' | string = 'tops',
  dynamicOffsets?: DynamicBrandOffsetState
): TranslatedBrandMatrix {
  const lock: MeasurementLock =
    'profile_id' in lockOrProfile ? fitProfileToMeasurementLock(lockOrProfile) : lockOrProfile;
  const lower = isLowerBodyCategory(category);
  const dept: ShopperDepartment = lock.department === 'Women' ? 'Women' : 'Men';

  // Fit preference shifts target index smoothly
  const prefCmShift =
    lock.fitPreference === 'slim'
      ? -1.5
      : lock.fitPreference === 'relaxed'
        ? 2.2
        : lock.fitPreference === 'oversized'
          ? 5.0
          : 0;

  // Estimate Uniqlo SEA neutral index (XXS=0, XS=1, S=2, M=3, L=4, XL=5, XXL=6)
  const neutralValue = lower ? lock.waist + prefCmShift * 0.6 : lock.chest + prefCmShift;
  const rawIdx = lower
    ? dept === 'Women'
      ? (neutralValue - 58) / 5.5
      : (neutralValue - 68) / 5.8
    : dept === 'Women'
      ? (neutralValue - 74) / 5.6
      : (neutralValue - 80) / 6.2;

  const uniqloBaseIdx = Math.max(0, Math.min(STANDARD_SIZE_LADDER.length - 1, Math.round(rawIdx)));
  const uniqloBaseSize = STANDARD_SIZE_LADDER[uniqloBaseIdx];
  const uniqloOffset = getBrandOffset('Uniqlo', lower ? 'Bottoms' : 'Tops', dept, dynamicOffsets);
  const stepCm = lower ? LADDER_STEP_CM.bottomsWaist : LADDER_STEP_CM.topsChest;

  const brands = CORE_SEA_AU_BRANDS.map((brand) => {
    const off = getBrandOffset(brand, lower ? 'Bottoms' : 'Tops', dept, dynamicOffsets);
    const diffVsUniqlo = lower
      ? off.waistOffsetCm - uniqloOffset.waistOffsetCm
      : off.chestOffsetCm - uniqloOffset.chestOffsetCm;

    // If a brand runs smaller than Uniqlo (diffVsUniqlo < 0), user steps UP in tag size
    const stepShift =
      Math.abs(diffVsUniqlo) >= 2.3
        ? (diffVsUniqlo < 0 ? 1 : -1) * Math.max(1, Math.round(Math.abs(diffVsUniqlo) / (stepCm * 0.72)))
        : 0;

    return {
      brand,
      size: shiftLetterSize(uniqloBaseSize, stepShift),
      system: off.sizingSystem,
      chestOffsetVsUniqloCm: Math.round((off.chestOffsetCm - uniqloOffset.chestOffsetCm) * 10) / 10,
      waistOffsetVsUniqloCm: Math.round((off.waistOffsetCm - uniqloOffset.waistOffsetCm) * 10) / 10,
      note: off.notes,
      feedbackSamples: off.sampleCount,
    };
  });

  const zara = brands.find((b) => b.brand === 'Zara')!;
  const uniqlo = brands.find((b) => b.brand === 'Uniqlo')!;
  const deltaCm = Math.round(
    Math.abs(lower ? zara.waistOffsetVsUniqloCm : zara.chestOffsetVsUniqloCm)
  );
  const metric = lower ? 'waist' : 'chest';

  const headline = `Size ${zara.size} in Zara ≈ Size ${uniqlo.size} in Uniqlo${
    deltaCm > 0 ? ` (+${deltaCm} cm ${metric})` : ''
  }`;

  return {
    category: lower ? 'bottoms' : 'tops',
    headline,
    brands,
  };
}

/**
 * Translates a user's MEASUREMENT_LOCK and current brand recommendation into cross-brand
 * equivalents across the SEA/AU core cohort (Uniqlo, Zara, H&M, Cotton On).
 */
export function getCrossBrandSizeEquivalents(
  profile: FitProfile | null,
  brandName: string,
  recommendedSize: string,
  category: string,
  dynamicOffsets?: DynamicBrandOffsetState
): CrossBrandEquivalentResult | null {
  if (!profile) return null;
  const lower = isLowerBodyCategory(category);
  const dept: ShopperDepartment = profile.department === 'Women' ? 'Women' : 'Men';

  const anchorOffset = getBrandOffset(brandName, category, dept, dynamicOffsets);
  const normalizedBase = normalizeLetterSize(recommendedSize);

  let neutralBaseIndex = normalizedBase ? STANDARD_SIZE_LADDER.indexOf(normalizedBase) : -1;
  if (neutralBaseIndex === -1) {
    if (lower && profile.waist_cm !== null) {
      const approx =
        dept === 'Women' ? (profile.waist_cm - 61) / 5.5 : (profile.waist_cm - 71) / 6.0;
      neutralBaseIndex = Math.max(0, Math.min(STANDARD_SIZE_LADDER.length - 1, Math.round(approx)));
    } else if (profile.chest_cm !== null) {
      const approx =
        dept === 'Women' ? (profile.chest_cm - 79) / 5.5 : (profile.chest_cm - 84) / 6.5;
      neutralBaseIndex = Math.max(0, Math.min(STANDARD_SIZE_LADDER.length - 1, Math.round(approx)));
    }
  }

  if (neutralBaseIndex === -1) return null;

  const baseLadderSize = STANDARD_SIZE_LADDER[neutralBaseIndex];
  const anchorCm = lower ? anchorOffset.waistOffsetCm : anchorOffset.chestOffsetCm;
  const stepCm = lower ? LADDER_STEP_CM.bottomsWaist : LADDER_STEP_CM.topsChest;

  const equivalents: BrandSizeEquivalentItem[] = CORE_SEA_AU_BRANDS.map((coreBrand) => {
    const targetOffset = getBrandOffset(coreBrand, category, dept, dynamicOffsets);
    const targetCm = lower ? targetOffset.waistOffsetCm : targetOffset.chestOffsetCm;

    const cmDiff = anchorCm - targetCm;
    const stepShift =
      Math.abs(cmDiff) >= 2.6
        ? (cmDiff > 0 ? 1 : -1) * Math.round(Math.abs(cmDiff) / (stepCm * 0.72))
        : 0;

    const eqSize = shiftLetterSize(baseLadderSize, stepShift);
    return {
      brand: coreBrand,
      size: eqSize,
      system: targetOffset.sizingSystem,
      offsetVsAnchorChestCm:
        Math.round((targetOffset.chestOffsetCm - anchorOffset.chestOffsetCm) * 10) / 10,
      offsetVsAnchorWaistCm:
        Math.round((targetOffset.waistOffsetCm - anchorOffset.waistOffsetCm) * 10) / 10,
      sampleCount: targetOffset.sampleCount,
    };
  });

  const uniqloEq = equivalents.find((e) => e.brand === 'Uniqlo');
  const zaraEq = equivalents.find((e) => e.brand === 'Zara');
  const hmEq = equivalents.find((e) => e.brand === 'H&M');
  const cottonOnEq = equivalents.find((e) => e.brand === 'Cotton On');

  const uniqloOff = getBrandOffset('Uniqlo', category, dept, dynamicOffsets);
  const zaraOff = getBrandOffset('Zara', category, dept, dynamicOffsets);
  const metricLabel = lower ? 'waist' : 'chest';
  const uzDiff = Math.round(
    Math.abs(
      lower
        ? uniqloOff.waistOffsetCm - zaraOff.waistOffsetCm
        : uniqloOff.chestOffsetCm - zaraOff.chestOffsetCm
    )
  );

  let summary = '';
  if (normalizeBrandKey(brandName) === 'uniqlo' && zaraEq) {
    summary = `Uniqlo ${recommendedSize} ≈ Zara ${zaraEq.size}${uzDiff > 0 ? ` (+${uzDiff} cm ${metricLabel})` : ''}`;
  } else if (normalizeBrandKey(brandName) === 'zara' && uniqloEq) {
    summary = `Size ${recommendedSize} in Zara ≈ Size ${uniqloEq.size} in Uniqlo${uzDiff > 0 ? ` (+${uzDiff} cm ${metricLabel})` : ''}`;
  } else if (normalizeBrandKey(brandName) === 'h&m' && uniqloEq && zaraEq) {
    summary = `H&M ${recommendedSize} ≈ Uniqlo ${uniqloEq.size} · Zara ${zaraEq.size}`;
  } else if (normalizeBrandKey(brandName) === 'cotton on' && uniqloEq && zaraEq) {
    summary = `Cotton On ${recommendedSize} ≈ Uniqlo ${uniqloEq.size} · Zara ${zaraEq.size}`;
  } else if (uniqloEq && zaraEq && hmEq && cottonOnEq) {
    summary = `Uniqlo ${uniqloEq.size} ≈ Zara ${zaraEq.size}${uzDiff > 0 ? ` (+${uzDiff} cm ${metricLabel})` : ''} · H&M ${hmEq.size} · Cotton On ${cottonOnEq.size}`;
  }

  return {
    summary,
    anchorBrand: brandName,
    anchorSize: recommendedSize,
    equivalents,
    coreBrandNotes: anchorOffset.notes,
  };
}
