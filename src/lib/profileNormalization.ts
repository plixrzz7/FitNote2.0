import type {
  Brand,
  FitFeedbackOutcome,
  FitPreference,
  FitProfile,
  Measurement,
  Product,
  ShopperDepartment,
  SizeChart,
} from '../types/fitnote';
import { compareBodyProfileToChart, isVerifiedChart, resolveChartsForProduct } from './sizingEngine';

export interface NormalizedSizeRow {
  sizeLabel: string;
  chestCm: number | null;
  waistCm: number | null;
  hipsCm: number | null;
  sourceType: SizeChart['measurement_type'];
}

export interface BrandSizeAnchorSelection {
  brandId: string;
  brandName: string;
  chartId?: string;
  sizeLabel: string;
  category?: string;
  fitFeel?: FitFeedbackOutcome;
}

export interface AxisNormalizationDetail {
  valueCm: number | null;
  spreadCm: number;
  sources: string[];
}

export interface NormalizedProfileResult {
  profile: FitProfile;
  axisDetails: {
    chest: AxisNormalizationDetail;
    waist: AxisNormalizationDetail;
    hips: AxisNormalizationDetail;
  };
  translatedBrandsCount: number;
  confidence: 'high' | 'medium' | 'low';
  summary: string;
}

export type CheckoutValidationState =
  | 'locked_match'
  | 'between_sizes'
  | 'mismatch_tight'
  | 'mismatch_loose'
  | 'outside_range'
  | 'no_profile';

export interface CheckoutValidationResult {
  state: CheckoutValidationState;
  selectedSize: string;
  recommendedSize: string | null;
  headline: string;
  detail: string;
  canProceedDirectly: boolean;
  deltaSummary: string | null;
}

// Standard body-ease deduction when normalizing finished-garment / flat-lay charts back to body cm
const GARMENT_TO_BODY_EASE_CM = {
  chest: 6.0,
  waist: 4.0,
  hips: 5.0,
};

const FIT_FEEL_ADJUSTMENT_CM: Record<FitFeedbackOutcome, number> = {
  too_tight: 3.0, // Garment feels tight -> user's actual body is larger than chart midpoint
  perfect: 0,
  too_loose: -3.0, // Garment feels loose -> user's actual body is smaller than chart midpoint
};

/**
 * Translates any brand-specific size chart (cm or inches; body, flat-lay, or finished garment)
 * into canonical body-centimetre rows so heterogeneous retailer charts share one coordinate system.
 */
export function normalizeBrandChartRows(
  chart: SizeChart,
  allMeasurements: Measurement[]
): NormalizedSizeRow[] {
  if (!isVerifiedChart(chart)) return [];
  const rowsBySize = new Map<string, Measurement[]>();
  const sizeOrder: string[] = [];

  for (const m of allMeasurements) {
    if (m.chart_id !== chart.chart_id) continue;
    if (!rowsBySize.has(m.size_label)) {
      sizeOrder.push(m.size_label);
      rowsBySize.set(m.size_label, []);
    }
    rowsBySize.get(m.size_label)!.push(m);
  }

  const pickAxis = (items: Measurement[], names: string[]): Measurement | undefined =>
    items.find((m) => names.includes(m.measurement_name));

  const toBodyCm = (m: Measurement | undefined, axis: 'chest' | 'waist' | 'hips'): number | null => {
    if (!m || !Number.isFinite(m.normalized_cm) || m.normalized_cm <= 0) return null;
    if (chart.measurement_type === 'body') {
      return Math.round(m.normalized_cm * 10) / 10;
    }
    if (chart.measurement_type === 'flat_lay') {
      // Flat width x2 = garment circumference, then subtract standard drape ease for canonical body cm
      const circ = m.normalized_cm * 2;
      return Math.round(Math.max(45, circ - GARMENT_TO_BODY_EASE_CM[axis]) * 10) / 10;
    }
    // finished_garment circumference
    return Math.round(Math.max(45, m.normalized_cm - GARMENT_TO_BODY_EASE_CM[axis]) * 10) / 10;
  };

  return sizeOrder.map((sizeLabel) => {
    const items = rowsBySize.get(sizeLabel) ?? [];
    const chestM = pickAxis(items, [
      'body_chest',
      'chest',
      'body_bust',
      'bust',
      'chest_width',
      'flat_chest_width',
      'body_width',
      'bust_circumference',
      'chest_circumference',
      'garment_bust',
    ]);
    const waistM = pickAxis(items, ['body_waist', 'waist', 'garment_waist', 'waist_width']);
    const hipsM = pickAxis(items, ['body_hips', 'hips', 'hip', 'garment_hips']);

    return {
      sizeLabel,
      chestCm: toBodyCm(chestM, 'chest'),
      waistCm: toBodyCm(waistM, 'waist'),
      hipsCm: toBodyCm(hipsM, 'hips'),
      sourceType: chart.measurement_type,
    };
  });
}

/**
 * Lists all verified brands + their available sizes for a chosen department so users
 * can pick sizes they already own and normalize them into one canonical Fit Profile.
 */
export function getNormalizableBrandCharts(
  brands: Brand[],
  charts: SizeChart[],
  measurements: Measurement[],
  department: ShopperDepartment
): Array<{
  brandId: string;
  brandName: string;
  chartId: string;
  genderContext: string;
  sizes: string[];
}> {
  const brandById = new Map(brands.map((b) => [b.brand_id, b]));
  const result: Array<{
    brandId: string;
    brandName: string;
    chartId: string;
    genderContext: string;
    sizes: string[];
  }> = [];

  const seenBrands = new Set<string>();

  // Prefer verified official body charts matching the department, falling back to unisex
  const candidateCharts = charts
    .filter((c) => isVerifiedChart(c) && !c.product_id && c.measurement_type === 'body')
    .sort((a, b) => {
      const aExact = a.gender_context === department ? 0 : a.gender_context === 'Unisex' ? 1 : 2;
      const bExact = b.gender_context === department ? 0 : b.gender_context === 'Unisex' ? 1 : 2;
      return aExact - bExact;
    });

  for (const chart of candidateCharts) {
    if (seenBrands.has(chart.brand_id)) continue;
    const g = chart.gender_context ?? 'Unisex';
    if (department !== 'Unisex' && g !== department && g !== 'Unisex') continue;
    const brand = brandById.get(chart.brand_id);
    if (!brand) continue;

    const rows = normalizeBrandChartRows(chart, measurements);
    const sizes = rows
      .filter((r) => r.chestCm !== null || r.waistCm !== null || r.hipsCm !== null)
      .map((r) => r.sizeLabel);
    if (sizes.length === 0) continue;

    seenBrands.add(chart.brand_id);
    result.push({
      brandId: brand.brand_id,
      brandName: brand.name,
      chartId: chart.chart_id,
      genderContext: g,
      sizes,
    });
  }

  return result.sort((a, b) => a.brandName.localeCompare(b.brandName));
}

function blendAxisReadings(
  readings: Array<{ cm: number; weight: number; label: string }>
): AxisNormalizationDetail {
  if (readings.length === 0) {
    return { valueCm: null, spreadCm: 0, sources: [] };
  }
  const totalWeight = readings.reduce((sum, r) => sum + r.weight, 0);
  const weightedMean =
    readings.reduce((sum, r) => sum + r.cm * r.weight, 0) / Math.max(0.01, totalWeight);
  const min = Math.min(...readings.map((r) => r.cm));
  const max = Math.max(...readings.map((r) => r.cm));
  const spread = Math.round(((max - min) / 2) * 10) / 10;

  return {
    valueCm: Math.round(weightedMean * 10) / 10,
    spreadCm: readings.length > 1 ? Math.max(0.5, spread) : 1.5,
    sources: readings.map((r) => r.label),
  };
}

/**
 * Translates 1 or more brand-specific size selections into a single, normalized APTUM FitProfile.
 * Handles unit differences, chart types, fit feel adjustments ("tight / perfect / loose"),
 * and multi-brand triangulation so any shopper gets one portable cm profile across all brands.
 */
export function translateBrandSizesToNormalizedProfile(
  selections: BrandSizeAnchorSelection[],
  charts: SizeChart[],
  measurements: Measurement[],
  options: {
    profileId?: string;
    name?: string;
    department: ShopperDepartment;
    preference: FitPreference;
    existingInseamCm?: number | null;
  }
): NormalizedProfileResult | null {
  if (selections.length === 0) return null;

  const chestReadings: Array<{ cm: number; weight: number; label: string }> = [];
  const waistReadings: Array<{ cm: number; weight: number; label: string }> = [];
  const hipsReadings: Array<{ cm: number; weight: number; label: string }> = [];

  let matchedCount = 0;

  for (const sel of selections) {
    const chart =
      (sel.chartId ? charts.find((c) => c.chart_id === sel.chartId) : undefined) ??
      charts.find(
        (c) =>
          c.brand_id === sel.brandId &&
          isVerifiedChart(c) &&
          !c.product_id &&
          (c.gender_context === options.department ||
            c.gender_context === 'Unisex' ||
            options.department === 'Unisex')
      ) ??
      charts.find((c) => c.brand_id === sel.brandId && isVerifiedChart(c));

    if (!chart) continue;
    const rows = normalizeBrandChartRows(chart, measurements);
    const targetNorm = sel.sizeLabel.trim().toLowerCase();
    const matchedRow =
      rows.find((r) => r.sizeLabel.trim().toLowerCase() === targetNorm) ??
      rows.find((r) => r.sizeLabel.trim().toLowerCase().split(/[\s(/]/)[0] === targetNorm);
    if (!matchedRow) continue;

    matchedCount += 1;
    const feelDelta = FIT_FEEL_ADJUSTMENT_CM[sel.fitFeel ?? 'perfect'] ?? 0;
    const baseWeight = chart.measurement_type === 'body' ? 1.0 : 0.7;
    const sourceTag = `${sel.brandName} ${matchedRow.sizeLabel}`;

    if (matchedRow.chestCm !== null) {
      chestReadings.push({
        cm: Math.min(165, Math.max(60, matchedRow.chestCm + feelDelta)),
        weight: baseWeight,
        label: sourceTag,
      });
    }
    if (matchedRow.waistCm !== null) {
      waistReadings.push({
        cm: Math.min(150, Math.max(50, matchedRow.waistCm + feelDelta * 0.85)),
        weight: baseWeight,
        label: sourceTag,
      });
    }
    if (matchedRow.hipsCm !== null) {
      hipsReadings.push({
        cm: Math.min(170, Math.max(68, matchedRow.hipsCm + feelDelta * 0.9)),
        weight: baseWeight,
        label: sourceTag,
      });
    }
  }

  if (matchedCount === 0) return null;

  const chest = blendAxisReadings(chestReadings);
  const waist = blendAxisReadings(waistReadings);
  const hips = blendAxisReadings(hipsReadings);

  if (chest.valueCm === null && waist.valueCm === null && hips.valueCm === null) {
    return null;
  }

  const profile: FitProfile = {
    profile_id: options.profileId ?? `norm_${Date.now().toString(36)}`,
    name: options.name?.trim() || 'My Fit',
    department: options.department,
    chest_cm: chest.valueCm,
    waist_cm: waist.valueCm,
    hips_cm: hips.valueCm,
    inseam_cm: options.existingInseamCm ?? null,
    preference: options.preference,
    updated_at: new Date().toISOString(),
    local_only_consent: true,
  };

  const confidence: 'high' | 'medium' | 'low' =
    matchedCount >= 2 ? 'high' : matchedCount === 1 && chest.valueCm && waist.valueCm ? 'medium' : 'low';

  const summaryParts: string[] = [];
  if (chest.valueCm !== null) summaryParts.push(`Chest ${chest.valueCm} cm`);
  if (waist.valueCm !== null) summaryParts.push(`Waist ${waist.valueCm} cm`);
  if (hips.valueCm !== null) summaryParts.push(`Hips ${hips.valueCm} cm`);

  return {
    profile,
    axisDetails: { chest, waist, hips },
    translatedBrandsCount: matchedCount,
    confidence,
    summary: `Normalized from ${matchedCount} brand chart${matchedCount > 1 ? 's' : ''} (${summaryParts.join(' · ')}).`,
  };
}

/**
 * Direct checkout validation against the user's saved Fit Profile.
 * Runs right before leaving for the retailer checkout to confirm the selected size
 * matches the user's normalized profile—or warns clearly with exact centimetre deltas.
 */
export function validateCheckoutSizeAgainstProfile(
  product: Product,
  selectedSize: string,
  charts: SizeChart[],
  measurements: Measurement[],
  profile: FitProfile | null
): CheckoutValidationResult {
  const hasMeasurements = Boolean(
    profile && (profile.chest_cm || profile.waist_cm || profile.hips_cm)
  );
  if (!profile || !hasMeasurements) {
    return {
      state: 'no_profile',
      selectedSize,
      recommendedSize: null,
      headline: 'Fit profile not set yet',
      detail: 'Scan once or normalize from a brand you own to validate this size before checkout.',
      canProceedDirectly: false,
      deltaSummary: null,
    };
  }

  const resolved = resolveChartsForProduct(product, charts, measurements);
  if (!resolved.bodyChart) {
    return {
      state: 'outside_range',
      selectedSize,
      recommendedSize: null,
      headline: 'Manual check recommended',
      detail: 'No official body chart is linked to this item yet—verify directly on the store page.',
      canProceedDirectly: true,
      deltaSummary: null,
    };
  }

  const outcome = compareBodyProfileToChart(
    resolved.bodyChart,
    measurements,
    profile,
    product.category
  );

  if (outcome.status === 'abstained' || !outcome.recommended_size) {
    return {
      state: 'outside_range',
      selectedSize,
      recommendedSize: null,
      headline: 'Outside verified chart range',
      detail:
        outcome.abstention_reason ??
        'Your saved profile sits outside this garment’s published size range.',
      canProceedDirectly: false,
      deltaSummary: null,
    };
  }

  const targetRow = outcome.rows.find(
    (r) => r.size_label.trim().toLowerCase() === selectedSize.trim().toLowerCase()
  );
  const recSize = outcome.recommended_size;
  const profileLabel = profile.name || 'My Fit';

  const buildDeltaSummary = (row: (typeof outcome.rows)[number] | undefined): string | null => {
    if (!row) return null;
    const bits: string[] = [];
    if (row.chest_delta_cm !== null && outcome.primary_axes.includes('chest')) {
      const label = product.gender_context === 'Men' ? 'Chest' : 'Bust';
      bits.push(`${label} ${row.chest_delta_cm >= 0 ? '+' : ''}${row.chest_delta_cm.toFixed(1)} cm`);
    }
    if (row.waist_delta_cm !== null && outcome.primary_axes.includes('waist')) {
      bits.push(`Waist ${row.waist_delta_cm >= 0 ? '+' : ''}${row.waist_delta_cm.toFixed(1)} cm`);
    }
    if (row.hips_delta_cm !== null && outcome.primary_axes.includes('hips')) {
      bits.push(`Hips ${row.hips_delta_cm >= 0 ? '+' : ''}${row.hips_delta_cm.toFixed(1)} cm`);
    }
    return bits.length > 0 ? bits.join(' · ') : null;
  };

  const deltaSummary = buildDeltaSummary(targetRow);

  if (selectedSize.trim().toLowerCase() === recSize.trim().toLowerCase()) {
    if (outcome.between_sizes_note) {
      return {
        state: 'between_sizes',
        selectedSize: recSize,
        recommendedSize: recSize,
        headline: `Size ${recSize} validated · Split proportions`,
        detail: outcome.between_sizes_note,
        canProceedDirectly: true,
        deltaSummary,
      };
    }
    return {
      state: 'locked_match',
      selectedSize: recSize,
      recommendedSize: recSize,
      headline: `Fit locked for ${profileLabel}`,
      detail: `Size ${recSize} matches your normalized measurements and ${profile.preference} fit preference.`,
      canProceedDirectly: true,
      deltaSummary,
    };
  }

  // User picked a different size than their profile recommendation -> compute tight vs loose direction
  const selIdx = outcome.rows.findIndex(
    (r) => r.size_label.trim().toLowerCase() === selectedSize.trim().toLowerCase()
  );
  const recIdx = outcome.rows.findIndex(
    (r) => r.size_label.trim().toLowerCase() === recSize.trim().toLowerCase()
  );
  const isSmaller = selIdx !== -1 && recIdx !== -1 ? selIdx < recIdx : false;

  return {
    state: isSmaller ? 'mismatch_tight' : 'mismatch_loose',
    selectedSize,
    recommendedSize: recSize,
    headline: isSmaller
      ? `Size ${selectedSize} may run tight`
      : `Size ${selectedSize} may run roomy`,
    detail: isSmaller
      ? `Your saved profile (${profileLabel}) maps to ${recSize}. Size ${selectedSize} sits smaller than your normalized measurements.`
      : `Your saved profile (${profileLabel}) maps to ${recSize}. Size ${selectedSize} gives extra ease beyond your saved ${profile.preference} preference.`,
    canProceedDirectly: false,
    deltaSummary,
  };
}
