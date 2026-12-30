import { computeBmiVolumePrior } from './aptumAnthropometrics';
import type { FitPreference, FitProfile, ShopperDepartment } from '../types/fitnote';

export type BrandCutTag =
  | 'regular'
  | 'boxy'
  | 'slim'
  | 'oversized'
  | 'asian_cut'
  | 'cropped';

export type GarmentCategoryTag = 'top' | 'bottom' | 'outerwear' | 'dress';

export type ChestMeasurementMode = 'auto' | 'pit_to_pit' | 'full';

export type AccuracyMode = 'high_measured' | 'estimated_visual';

export interface QuickProfileInput {
  heightCm: number | null;
  weightKg: number | null;
  preference: FitPreference;
  department?: ShopperDepartment;
}

export interface CheckBodyBaseline {
  source: 'saved_profile' | 'quick_input';
  label: string;
  heightCm: number;
  weightKg: number | null;
  chestCm: number;
  waistCm: number;
  hipsCm: number;
  inseamCm: number;
  shoulderCm: number;
  torsoMidHipCm: number;
  preference: FitPreference;
  department: ShopperDepartment;
  detectedBuild?: string;
}

export interface ChartExtractedRow {
  sizeLabel: string;
  chestCm: number | null;
  chestIsFlat?: boolean;
  waistCm?: number | null;
  waistIsFlat?: boolean;
  hipsCm?: number | null;
  hipsIsFlat?: boolean;
  lengthCm: number | null;
  shoulderCm: number | null;
  inseamCm?: number | null;
  heightMinCm?: number | null;
  heightMaxCm?: number | null;
  weightMinKg?: number | null;
  weightMaxKg?: number | null;
}

export interface CheckItemMeasurementsInput {
  chestCm?: number | null;
  chestMode?: ChestMeasurementMode;
  waistCm?: number | null;
  waistIsFlat?: boolean;
  hipsCm?: number | null;
  hipsIsFlat?: boolean;
  lengthCm?: number | null;
  shoulderCm?: number | null;
  inseamCm?: number | null;
  heightMinCm?: number | null;
  heightMaxCm?: number | null;
  weightMinKg?: number | null;
  weightMaxKg?: number | null;
  taggedSize?: string;
  brandCut?: BrandCutTag;
  garmentCategory?: GarmentCategoryTag;
  pastedNotes?: string;
  garmentLabel?: string;
  measurementSource?: 'manual' | 'chart_ocr' | 'none';
  measurementType?: 'garment' | 'body' | 'height_weight';
  hasUploadedImage?: boolean;
  visualNotes?: string;
}

export interface BreakdownRow {
  label: string;
  metric: string;
  note: string;
}

export interface CheckItemFitResult {
  accuracyMode: AccuracyMode;
  accuracyLabel: string;
  accuracyCaveat: string | null;
  verdict: string;
  sizeAction: 'keep' | 'size_up' | 'size_down' | 'verify_measurements';
  breakdown: BreakdownRow[];
  resolvedGarmentChestCm: number | null;
  resolvedPitToPitCm: number | null;
  chestEaseCm: number | null;
}

export const BRAND_CUT_OPTIONS: Array<{ value: BrandCutTag; label: string }> = [
  { value: 'regular', label: 'Regular' },
  { value: 'boxy', label: 'Boxy' },
  { value: 'slim', label: 'Slim' },
  { value: 'oversized', label: 'Oversized' },
  { value: 'asian_cut', label: 'Asian cut' },
  { value: 'cropped', label: 'Cropped' },
];

const EASE_TARGETS_CM: Record<
  FitPreference,
  { min: number; ideal: number; max: number; label: string }
> = {
  fitted: { min: 4, ideal: 6.5, max: 9.5, label: 'fitted' },
  regular: { min: 8.5, ideal: 12, max: 16, label: 'regular' },
  relaxed: { min: 14, ideal: 18, max: 23, label: 'relaxed' },
  oversized: { min: 19, ideal: 24, max: 32, label: 'oversized' },
};

/**
 * Computes the effective garment chest ease window taking BOTH the shopper's
 * fit preference AND the garment's designed cut into account so boxy/oversized
 * garments are not wrongly downsized 1-2 sizes into tight/short silhouettes.
 */
function getEffectiveEaseTarget(
  preference: FitPreference,
  cut: BrandCutTag,
  garmentCategory: GarmentCategoryTag = 'top'
): { min: number; ideal: number; max: number; label: string } {
  const base = EASE_TARGETS_CM[preference];
  const rawCutShift =
    cut === 'oversized' ? 10 : cut === 'boxy' ? 8.5 : cut === 'slim' ? -2.5 : 0;
  // If the shopper explicitly wants Fitted on a boxy/oversized piece, keep only ~45% of the cut shift
  const cutShift =
    preference === 'fitted' && rawCutShift > 0
      ? Math.round(rawCutShift * 0.45 * 10) / 10
      : preference === 'oversized' && rawCutShift > 0
        ? Math.round(rawCutShift * 0.55 * 10) / 10
        : rawCutShift;
  const layerShift = garmentCategory === 'outerwear' ? 4.5 : garmentCategory === 'dress' ? -1.5 : 0;
  const shift = cutShift + layerShift;

  return {
    min: Math.max(3, round1(base.min + shift * 0.85)),
    ideal: Math.max(5.5, round1(base.ideal + shift)),
    max: Math.max(9.5, round1(base.max + shift * 1.15)),
    label: base.label,
  };
}

function getEffectiveWaistEaseTarget(
  preference: FitPreference,
  cut: BrandCutTag
): { min: number; ideal: number; max: number; label: string } {
  const base: Record<FitPreference, { min: number; ideal: number; max: number }> = {
    fitted: { min: 0.5, ideal: 2.0, max: 4.5 },
    regular: { min: 1.5, ideal: 3.5, max: 6.5 },
    relaxed: { min: 2.5, ideal: 5.0, max: 9.0 },
    oversized: { min: 3.5, ideal: 6.5, max: 11.5 },
  };
  const b = base[preference];
  const shift = cut === 'oversized' || cut === 'boxy' ? 2.0 : cut === 'slim' ? -0.5 : 0;
  return {
    min: Math.max(0, round1(b.min + shift * 0.5)),
    ideal: Math.max(1.5, round1(b.ideal + shift)),
    max: Math.max(4.5, round1(b.max + shift * 1.2)),
    label: preference,
  };
}

function normalizeWaistOrHipsToFullCm(
  rawValue: number | null | undefined,
  isFlat: boolean | undefined,
  flatThreshold: number,
  isBodyGuide: boolean
): { fullCm: number | null; flatCm: number | null } {
  if (rawValue == null || !Number.isFinite(rawValue) || rawValue <= 0) {
    return { fullCm: null, flatCm: null };
  }
  const treatAsFlat = isBodyGuide ? false : typeof isFlat === 'boolean' ? isFlat : rawValue <= flatThreshold;
  return {
    fullCm: round1(treatAsFlat ? rawValue * 2 : rawValue),
    flatCm: round1(treatAsFlat ? rawValue : rawValue / 2),
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

export function normalizeChestToFullCm(
  rawValue: number | null | undefined,
  mode: ChestMeasurementMode = 'auto'
): { fullCm: number | null; pitToPitCm: number | null; interpretedAsFlat: boolean } {
  if (rawValue == null || !Number.isFinite(rawValue) || rawValue <= 0) {
    return { fullCm: null, pitToPitCm: null, interpretedAsFlat: false };
  }
  const isFlat =
    mode === 'pit_to_pit' ? true : mode === 'full' ? false : rawValue <= 75;
  const fullCm = round1(isFlat ? rawValue * 2 : rawValue);
  const pitToPitCm = round1(isFlat ? rawValue : rawValue / 2);
  return { fullCm, pitToPitCm, interpretedAsFlat: isFlat };
}

/**
 * Extracts numeric cm/in measurements, tagged size, and cut keywords from raw
 * pasted product descriptions, retailer size tables, or Carousell/Taobao notes.
 */
export function parsePastedMeasurements(rawText: string): {
  chestCm: number | null;
  chestMode: ChestMeasurementMode;
  lengthCm: number | null;
  shoulderCm: number | null;
  taggedSize: string | null;
  brandCut: BrandCutTag | null;
} {
  const text = rawText.trim();
  if (!text) {
    return {
      chestCm: null,
      chestMode: 'auto',
      lengthCm: null,
      shoulderCm: null,
      taggedSize: null,
      brandCut: null,
    };
  }

  const toCm = (valStr: string, unitRaw?: string): number | null => {
    const val = Number.parseFloat(valStr);
    if (!Number.isFinite(val) || val <= 0) return null;
    const u = (unitRaw || '').toLowerCase();
    const isInch = u.startsWith('in') || u === '"';
    return round1(isInch ? val * 2.54 : val);
  };

  const matchNumber = (patterns: RegExp[]): { value: number; unit: string } | null => {
    for (const pattern of patterns) {
      const m = text.match(pattern);
      if (m && m[1]) {
        const cm = toCm(m[1], m[2]);
        if (cm !== null) {
          return { value: cm, unit: m[2] || 'cm' };
        }
      }
    }
    return null;
  };

  const ptpMatch = matchNumber([
    /(?:pit[\s-]*to[\s-]*pit|ptp|p2p|half[\s-]*chest|flat[\s-]*chest|chest[\s-]*width)\s*[:=\-]?\s*(\d{2,3}(?:\.\d+)?)\s*(cm|in|inch|inches|")?/i,
  ]);
  const fullChestMatch = matchNumber([
    /(?:chest|bust)\s*(?:circumference|around|girth)?\s*[:=\-]?\s*(\d{2,3}(?:\.\d+)?)\s*(cm|in|inch|inches|")?/i,
  ]);

  let chestCm: number | null = null;
  let chestMode: ChestMeasurementMode = 'auto';
  if (ptpMatch) {
    chestCm = ptpMatch.value;
    chestMode = ptpMatch.value <= 78 ? 'pit_to_pit' : 'full';
  } else if (fullChestMatch) {
    chestCm = fullChestMatch.value;
    chestMode = fullChestMatch.value <= 75 ? 'pit_to_pit' : 'full';
  }

  const lengthMatch = matchNumber([
    /(?:body[\s-]*length|back[\s-]*length|front[\s-]*length|garment[\s-]*length|total[\s-]*length|length|len)\s*[:=\-]?\s*(\d{2,3}(?:\.\d+)?)\s*(cm|in|inch|inches|")?/i,
  ]);
  const shoulderMatch = matchNumber([
    /(?:shoulder[\s-]*width|across[\s-]*shoulder|shoulders?|shldr)\s*[:=\-]?\s*(\d{2,3}(?:\.\d+)?)\s*(cm|in|inch|inches|")?/i,
  ]);

  const sizeMatch = text.match(
    /(?:tagged[\s-]*size|tag[\s-]*size|size)\s*[:=\-]?\s*(XXS|XS|S|M|L|XL|XXL|2XL|3XL|EU\s*\d{2}|UK\s*\d{1,2}|US\s*\d{1,2})\b/i
  );

  let brandCut: BrandCutTag | null = null;
  if (/\b(?:asian\s*cut|asian\s*fit|asian\s*siz|jp\s*fit|kr\s*fit|korea|taobao|smaller\s*cut)\b/i.test(text)) {
    brandCut = 'asian_cut';
  } else if (/\b(?:boxy|wide[\s-]*body|square\s*fit)\b/i.test(text)) {
    brandCut = 'boxy';
  } else if (/\b(?:oversized|baggy|drop[\s-]*shoulder|super\s*relaxed)\b/i.test(text)) {
    brandCut = 'oversized';
  } else if (/\b(?:cropped|crop\s*fit|short\s*hem)\b/i.test(text)) {
    brandCut = 'cropped';
  } else if (/\b(?:slim|skinny|tailored|fitted|muscle\s*fit)\b/i.test(text)) {
    brandCut = 'slim';
  } else if (/\b(?:regular|classic\s*fit|standard\s*fit)\b/i.test(text)) {
    brandCut = 'regular';
  }

  return {
    chestCm,
    chestMode,
    lengthCm: lengthMatch?.value ?? null,
    shoulderCm: shoulderMatch?.value ?? null,
    taggedSize: sizeMatch ? sizeMatch[1].toUpperCase().replace(/\s+/g, ' ') : null,
    brandCut,
  };
}

/**
 * Resolves the shopper's body measurements from their saved APTUM Fit Profile,
 * or falls back cleanly to quick Height / Weight / Preferred Fit inputs.
 */
export function resolveCheckBodyBaseline(
  profile: FitProfile | null,
  quickInput?: QuickProfileInput
): CheckBodyBaseline | null {
  if (profile && (profile.chest_cm != null || profile.height_cm != null)) {
    const dept: ShopperDepartment = profile.department ?? 'Unisex';
    const heightCm = clamp(profile.height_cm ?? (dept === 'Women' ? 164 : 175), 140, 225);
    const weightKg = profile.weight_kg ?? null;

    const prior =
      weightKg != null && weightKg >= 35 && weightKg <= 220
        ? computeBmiVolumePrior(heightCm, weightKg, dept, profile.frame_somatotype)
        : null;

    const chestCm = profile.chest_cm ?? prior?.chest ?? (dept === 'Women' ? 86 : 96);
    const waistCm =
      profile.waist_cm ??
      prior?.waist ??
      round1(chestCm * (dept === 'Women' ? 0.79 : 0.84));
    const hipsCm =
      profile.hips_cm ??
      prior?.hips ??
      round1(chestCm * (dept === 'Women' ? 1.09 : 0.96));
    const inseamCm =
      profile.inseam_cm != null && profile.inseam_cm >= 55
        ? round1(profile.inseam_cm)
        : round1(heightCm * (dept === 'Women' ? 0.44 : 0.45));

    const shoulderRatio = dept === 'Men' ? 0.254 : dept === 'Women' ? 0.236 : 0.245;
    const shoulderCm =
      profile.shoulder_width_cm != null && profile.shoulder_width_cm >= 32
        ? round1(profile.shoulder_width_cm)
        : round1(clamp(heightCm * shoulderRatio + (chestCm - 94) * 0.12, 35, 56));

    const torsoMidHipCm =
      profile.torso_length_cm != null && profile.torso_length_cm >= 45
        ? round1(profile.torso_length_cm)
        : round1(heightCm * (dept === 'Women' ? 0.375 : 0.398));

    return {
      source: 'saved_profile',
      label: profile.name?.trim() || 'Saved Fit Profile',
      heightCm: round1(heightCm),
      weightKg: weightKg != null ? round1(weightKg) : null,
      chestCm: round1(chestCm),
      waistCm: round1(waistCm),
      hipsCm: round1(hipsCm),
      inseamCm,
      shoulderCm,
      torsoMidHipCm,
      preference: profile.preference ?? 'regular',
      department: dept,
      detectedBuild: profile.detected_build,
    };
  }

  if (
    quickInput &&
    quickInput.heightCm != null &&
    quickInput.weightKg != null &&
    Number.isFinite(quickInput.heightCm) &&
    Number.isFinite(quickInput.weightKg) &&
    quickInput.heightCm >= 135 &&
    quickInput.heightCm <= 225 &&
    quickInput.weightKg >= 35 &&
    quickInput.weightKg <= 220
  ) {
    const dept: ShopperDepartment = quickInput.department ?? 'Unisex';
    const heightCm = round1(quickInput.heightCm);
    const weightKg = round1(quickInput.weightKg);
    const prior = computeBmiVolumePrior(heightCm, weightKg, dept);
    const shoulderRatio = dept === 'Men' ? 0.252 : dept === 'Women' ? 0.236 : 0.245;
    const shoulderCm = round1(clamp(heightCm * shoulderRatio + (prior.chest - 94) * 0.12, 35, 56));
    const torsoMidHipCm = round1(heightCm * (dept === 'Women' ? 0.375 : 0.398));
    const inseamCm = round1(heightCm * (dept === 'Women' ? 0.44 : 0.45));

    return {
      source: 'quick_input',
      label: `${heightCm} cm · ${weightKg} kg`,
      heightCm,
      weightKg,
      chestCm: round1(prior.chest),
      waistCm: round1(prior.waist),
      hipsCm: round1(prior.hips),
      inseamCm,
      shoulderCm,
      torsoMidHipCm,
      preference: quickInput.preference,
      department: dept,
    };
  }

  return null;
}

function classifyLengthDrop(
  lengthCm: number,
  baseline: CheckBodyBaseline
): { zone: string; shortZone: string; detail: string } {
  const diff = round1(lengthCm - baseline.torsoMidHipCm);
  if (diff <= -8) {
    return {
      zone: 'cropped above the waistband',
      shortZone: 'cropped above waist',
      detail: `${round1(lengthCm)} cm sits ~${Math.abs(Math.round(diff))} cm above mid-hip on a ${Math.round(baseline.heightCm)} cm frame (cropped / high-waist cut).`,
    };
  }
  if (diff <= -3) {
    return {
      zone: 'at high-hip / belt line',
      shortZone: 'high-hip',
      detail: `${round1(lengthCm)} cm lands cleanly around belt line / high-hip on ${Math.round(baseline.heightCm)} cm height.`,
    };
  }
  if (diff <= 3.5) {
    return {
      zone: 'at mid-hip',
      shortZone: 'mid-hip',
      detail: `${round1(lengthCm)} cm hits right at mid-hip on a ${Math.round(baseline.heightCm)} cm torso (balanced everyday length).`,
    };
  }
  if (diff <= 8) {
    return {
      zone: 'at low-hip / upper seat',
      shortZone: 'low-hip',
      detail: `${round1(lengthCm)} cm drops ~${Math.round(diff)} cm past mid-hip for relaxed seat coverage.`,
    };
  }
  return {
    zone: 'longline below the hip',
    shortZone: 'longline',
    detail: `${round1(lengthCm)} cm runs ~${Math.round(diff)} cm below mid-hip — expect a longline hem that visually shortens leg length unless tucked.`,
  };
}

function describeBuildSilhouette(
  baseline: CheckBodyBaseline,
  cut: BrandCutTag,
  easeCm: number | null,
  lengthZoneShort: string | null
): string {
  const heightNote =
    baseline.heightCm <= 167
      ? 'compact frame'
      : baseline.heightCm >= 180
        ? 'tall frame'
        : 'balanced frame';

  if (cut === 'asian_cut') {
    return `Asian-cut blocks run narrower through the chest and arms; on your ${heightNote}, size up one step unless measurements confirm enough ease.`;
  }
  if (cut === 'boxy') {
    if (lengthZoneShort === 'longline' || lengthZoneShort === 'low-hip') {
      return `Wide boxy body paired with a longer hem can swallow a ${heightNote} — looks sharpest with straight or wide trousers.`;
    }
    return `Boxy width with a cleaner hem creates modern shoulder structure without dragging down your ${heightNote}.`;
  }
  if (cut === 'cropped') {
    return `Shorter torso length emphasizes leg proportion on a ${heightNote}; pair with mid- or high-rise bottoms so it doesn't ride up.`;
  }
  if (cut === 'oversized') {
    return easeCm !== null && easeCm < 16
      ? `Labeled oversized, but the actual measurements read closer to a regular/relaxed drape on your ${baseline.chestCm} cm chest.`
      : `Intentionally roomy silhouette with drop-shoulder volume; keep bottoms clean or wide-leg to balance the drape on your ${heightNote}.`;
  }
  if (cut === 'slim') {
    return easeCm !== null && easeCm < 6
      ? `Close-cut slim silhouette will hug the chest and upper arms tightly on your build.`
      : `Tapered slim profile follows your torso lines cleanly with minimal excess fabric.`;
  }
  if (easeCm !== null) {
    if (easeCm >= 18) {
      return `Reads as a boxy/relaxed silhouette on your ${heightNote} with generous airflow through the body.`;
    }
    if (easeCm <= 7) {
      return `Reads as a closer, fitted silhouette that traces your chest and waist cleanly.`;
    }
  }
  return `Clean everyday drape suited to a ${heightNote} with ${baseline.preference} fit preference.`;
}

/**
 * Selects the best-matching size row from an OCR-extracted size chart based on
 * the user's tagged size or closest target chest ease.
 */
export function pickBestChartRow(
  rows: ChartExtractedRow[],
  baseline: CheckBodyBaseline,
  preferredTaggedSize?: string,
  measurementType: 'garment' | 'body' | 'height_weight' = 'garment',
  garmentCut: BrandCutTag = 'regular',
  garmentCategory: GarmentCategoryTag = 'top'
): ChartExtractedRow | null {
  if (!rows.length) return null;
  if (preferredTaggedSize?.trim()) {
    const target = preferredTaggedSize.trim().toUpperCase();
    const exact = rows.find((r) => r.sizeLabel.trim().toUpperCase() === target);
    if (exact) return exact;
  }

  if (measurementType === 'height_weight') {
    const userH = baseline.heightCm;
    const userW = baseline.weightKg ?? round1(((baseline.heightCm / 100) ** 2) * 22);
    const weightShift =
      baseline.preference === 'fitted'
        ? -3
        : baseline.preference === 'relaxed' && garmentCut !== 'oversized' && garmentCut !== 'boxy'
          ? 4
          : baseline.preference === 'oversized' && garmentCut !== 'oversized'
            ? 7
            : 0;
    const targetW = userW + weightShift;

    let best = rows[0];
    let bestScore = Number.POSITIVE_INFINITY;

    for (const row of rows) {
      const wMin = row.weightMinKg ?? row.weightMaxKg ?? null;
      const wMax = row.weightMaxKg ?? row.weightMinKg ?? null;
      const hMin = row.heightMinCm ?? row.heightMaxCm ?? null;
      const hMax = row.heightMaxCm ?? row.heightMinCm ?? null;
      if (wMin === null && hMin === null) continue;

      let score = 0;
      if (wMin !== null && wMax !== null) {
        const wMid = (wMin + wMax) / 2;
        const outsideW = targetW < wMin ? wMin - targetW : targetW > wMax ? targetW - wMax : 0;
        score += outsideW * 2.5 + Math.abs(targetW - wMid) * 0.4;
      }
      if (hMin !== null && hMax !== null) {
        const hMid = (hMin + hMax) / 2;
        const outsideH = userH < hMin ? hMin - userH : userH > hMax ? userH - hMax : 0;
        score += outsideH * 1.4 + Math.abs(userH - hMid) * 0.2;
      }
      if (score < bestScore) {
        bestScore = score;
        best = row;
      }
    }
    return best;
  }

  const bodyPrefShift: Record<FitPreference, number> = {
    fitted: -2,
    regular: 0,
    relaxed: garmentCut === 'oversized' || garmentCut === 'boxy' ? 0 : 4,
    oversized: garmentCut === 'oversized' ? 0 : garmentCut === 'boxy' ? 2 : 7,
  };
  const effectiveEase = getEffectiveEaseTarget(baseline.preference, garmentCut, garmentCategory);
  const waistEaseTarget = getEffectiveWaistEaseTarget(baseline.preference, garmentCut);
  const easeGoal =
    measurementType === 'body' ? bodyPrefShift[baseline.preference] : effectiveEase.ideal;
  const isBody = measurementType === 'body';

  let best = rows[0];
  let bestScore = Number.POSITIVE_INFINITY;

  for (const row of rows) {
    const chestMode: ChestMeasurementMode =
      isBody
        ? 'full'
        : row.chestIsFlat === true
          ? 'pit_to_pit'
          : row.chestIsFlat === false
            ? 'full'
            : 'auto';
    const { fullCm: fullChestCm } = normalizeChestToFullCm(row.chestCm, chestMode);
    const { fullCm: fullWaistCm } = normalizeWaistOrHipsToFullCm(
      row.waistCm,
      row.waistIsFlat,
      58,
      isBody
    );
    const { fullCm: fullHipsCm } = normalizeWaistOrHipsToFullCm(
      row.hipsCm,
      row.hipsIsFlat,
      68,
      isBody
    );
    const hasLength = row.lengthCm != null && Number.isFinite(row.lengthCm) && row.lengthCm > 0;
    const hasShoulder =
      row.shoulderCm != null && Number.isFinite(row.shoulderCm) && row.shoulderCm > 0;
    const hasInseam = row.inseamCm != null && Number.isFinite(row.inseamCm) && row.inseamCm > 0;

    if (
      fullChestCm == null &&
      fullWaistCm == null &&
      fullHipsCm == null &&
      !hasLength &&
      !hasShoulder &&
      !hasInseam
    ) {
      continue;
    }

    let score = 0;

    // 1. Chest scoring (for tops, outerwear, dresses)
    if (fullChestCm != null && garmentCategory !== 'bottom') {
      const delta = fullChestCm - baseline.chestCm;
      if (isBody) {
        const diff = delta - easeGoal;
        score += diff < 0 ? Math.abs(diff) * 2.1 : diff * 1.0;
      } else {
        const diff = delta - easeGoal;
        if (delta < 2) {
          score += (effectiveEase.min - delta) * 4.5 + 30;
        } else if (delta < effectiveEase.min) {
          score += (effectiveEase.min - delta) * 2.2 + Math.abs(diff) * 0.75;
        } else if (delta > effectiveEase.max) {
          score += (delta - effectiveEase.max) * 1.2 + Math.abs(diff) * 0.75;
        } else {
          score += Math.abs(diff) * 0.7;
        }
      }
    }

    // 2. Waist scoring (primary for bottoms, co-primary for dresses)
    if (fullWaistCm != null && (garmentCategory === 'bottom' || garmentCategory === 'dress')) {
      const wDelta = fullWaistCm - baseline.waistCm;
      const weightMult = garmentCategory === 'bottom' ? 1.25 : 0.85;
      if (isBody) {
        const wGoal = baseline.preference === 'fitted' ? -1 : baseline.preference === 'relaxed' ? 2 : 0;
        const diff = wDelta - wGoal;
        score += (diff < 0 ? Math.abs(diff) * 2.4 : diff * 1.0) * weightMult;
      } else {
        const diff = wDelta - waistEaseTarget.ideal;
        if (wDelta < -1) {
          score += ((waistEaseTarget.min - wDelta) * 5.0 + 28) * weightMult;
        } else if (wDelta < waistEaseTarget.min) {
          score += ((waistEaseTarget.min - wDelta) * 2.4 + Math.abs(diff) * 0.75) * weightMult;
        } else if (wDelta > waistEaseTarget.max) {
          score += ((wDelta - waistEaseTarget.max) * 1.4 + Math.abs(diff) * 0.75) * weightMult;
        } else {
          score += Math.abs(diff) * 0.75 * weightMult;
        }
      }
    }

    // 3. Hips scoring (secondary for bottoms & dresses — penalize tight hips sharply)
    if (fullHipsCm != null && (garmentCategory === 'bottom' || garmentCategory === 'dress')) {
      const hDelta = fullHipsCm - baseline.hipsCm;
      if (isBody) {
        score += hDelta < -2 ? Math.abs(hDelta + 2) * 2.2 : Math.abs(hDelta) * 0.5;
      } else {
        const minHipEase = garmentCut === 'slim' ? 2.5 : 5.0;
        if (hDelta < 1) {
          score += (minHipEase - hDelta) * 3.5 + 20;
        } else if (hDelta < minHipEase) {
          score += (minHipEase - hDelta) * 1.8;
        } else if (hDelta > 20) {
          score += (hDelta - 20) * 0.5;
        }
      }
    }

    // 4. Length / Inseam scoring
    if (garmentCategory === 'bottom') {
      if (hasInseam && row.inseamCm! >= 50) {
        const inseamDiff = row.inseamCm! - baseline.inseamCm;
        if (inseamDiff < -4) {
          score += Math.abs(inseamDiff + 4) * 1.5;
        } else if (inseamDiff > 7) {
          score += (inseamDiff - 7) * 0.6;
        }
      }
    } else if (hasLength && garmentCut !== 'cropped' && garmentCategory !== 'dress') {
      const lenDiff = row.lengthCm! - baseline.torsoMidHipCm;
      const desiredMinLenDiff =
        baseline.heightCm >= 188 ? -1.5 : baseline.heightCm >= 180 ? -2.2 : -3.0;
      const desiredMaxLenDiff =
        baseline.preference === 'oversized' || baseline.preference === 'relaxed' ? 7.0 : 4.5;
      if (lenDiff < desiredMinLenDiff) {
        score += (desiredMinLenDiff - lenDiff) * 3.5;
      } else if (lenDiff > desiredMaxLenDiff) {
        score += (lenDiff - desiredMaxLenDiff) * 1.1;
      } else {
        score += Math.abs(lenDiff - 0.5) * 0.25;
      }
    }

    // 5. Shoulder seam scoring (tops & outerwear)
    if (hasShoulder && garmentCategory !== 'bottom') {
      const shDiff = row.shoulderCm! - baseline.shoulderCm;
      if (shDiff < -1.0) {
        score += Math.abs(shDiff + 1.0) * 2.5;
      }
    }

    if (score < bestScore) {
      bestScore = score;
      best = row;
    }
  }
  return best;
}

/**
 * Honest, deterministic item fit comparison against an APTUM Fit Profile or
 * quick height/weight/fit baseline. Never fakes cm precision without numbers.
 */
export function evaluateAnyItemFit(
  baseline: CheckBodyBaseline,
  input: CheckItemMeasurementsInput
): CheckItemFitResult {
  const cut: BrandCutTag = input.brandCut ?? 'regular';
  const garmentCategory: GarmentCategoryTag = input.garmentCategory ?? 'top';
  const isBodyGuide = input.measurementType === 'body';
  const targetEase = getEffectiveEaseTarget(baseline.preference, cut, garmentCategory);
  const waistEaseTarget = getEffectiveWaistEaseTarget(baseline.preference, cut);

  const { fullCm: garmentChestCm, pitToPitCm } = normalizeChestToFullCm(
    input.chestCm,
    input.chestMode ?? 'auto'
  );
  const { fullCm: garmentWaistCm, flatCm: flatWaistCm } = normalizeWaistOrHipsToFullCm(
    input.waistCm,
    input.waistIsFlat,
    58,
    isBodyGuide
  );
  const { fullCm: garmentHipsCm, flatCm: flatHipsCm } = normalizeWaistOrHipsToFullCm(
    input.hipsCm,
    input.hipsIsFlat,
    68,
    isBodyGuide
  );
  const lengthCm =
    input.lengthCm != null && Number.isFinite(input.lengthCm) && input.lengthCm > 0
      ? round1(input.lengthCm)
      : null;
  const shoulderCm =
    input.shoulderCm != null && Number.isFinite(input.shoulderCm) && input.shoulderCm > 0
      ? round1(input.shoulderCm)
      : null;
  const inseamCm =
    input.inseamCm != null && Number.isFinite(input.inseamCm) && input.inseamCm > 0
      ? round1(input.inseamCm)
      : null;
  const hasHeightWeightBand =
    input.measurementType === 'height_weight' &&
    (input.weightMinKg != null ||
      input.weightMaxKg != null ||
      input.heightMinCm != null ||
      input.heightMaxCm != null);

  const hasAnyNumericMeasurement =
    garmentChestCm !== null ||
    garmentWaistCm !== null ||
    garmentHipsCm !== null ||
    lengthCm !== null ||
    shoulderCm !== null ||
    inseamCm !== null ||
    hasHeightWeightBand;

  const accuracyMode: AccuracyMode = hasAnyNumericMeasurement
    ? 'high_measured'
    : 'estimated_visual';

  const accuracyLabel =
    accuracyMode === 'high_measured'
      ? 'High Confidence (Measured Match)'
      : 'Estimated Visual Check (No Measurements)';

  const accuracyCaveat =
    accuracyMode === 'estimated_visual'
      ? input.hasUploadedImage
        ? 'Unmeasured photos cannot guarantee exact cm fit — paste the product link or upload the store size chart for a Measured Match.'
        : 'No numeric size chart could be read from this page — upload a screenshot of the store size chart for a Measured Match.'
      : baseline.source === 'quick_input'
        ? 'Using quick height/weight body estimate — run AI Fit Scan or save your APTUM Fit Profile for tighter precision.'
        : null;

  // --- CASE 1: Unmeasured visual / cut-only estimate (HONEST, NO FAKE CM) ---
  if (!hasAnyNumericMeasurement) {
    const cutLabel =
      BRAND_CUT_OPTIONS.find((c) => c.value === cut)?.label ?? 'Regular';
    const sizePrefix = input.taggedSize?.trim()
      ? `Tagged ${input.taggedSize.trim().toUpperCase()} (${cutLabel})`
      : `${cutLabel} cut`;

    let verdict = '';
    let sizeAction: CheckItemFitResult['sizeAction'] = 'verify_measurements';

    if (cut === 'asian_cut') {
      verdict = `${sizePrefix}: expect a narrower cut and shorter length — size up 1 and check measurements before buying.`;
      sizeAction = 'size_up';
    } else if (cut === 'slim' && (baseline.preference === 'relaxed' || baseline.preference === 'oversized')) {
      verdict = `${sizePrefix} runs tighter than your ${baseline.preference} preference — size up 1 or confirm cm specs first.`;
      sizeAction = 'size_up';
    } else if (cut === 'oversized' && baseline.preference === 'fitted') {
      verdict = `${sizePrefix} will drape much roomier than your fitted preference — size down 1 for closer proportions.`;
      sizeAction = 'size_down';
    } else if (cut === 'cropped') {
      verdict = `${sizePrefix}: hem will sit high around waist/high-hip on ${Math.round(baseline.heightCm)} cm — verify garment length cm before ordering.`;
    } else {
      verdict = `${sizePrefix}: looks aligned with a ${baseline.preference} silhouette visually, but exact cm fit requires a size chart or pit-to-pit spec.`;
    }

    const breakdown: BreakdownRow[] =
      garmentCategory === 'bottom'
        ? [
            {
              label: 'Waist',
              metric: 'No cm provided',
              note: `Your natural waist is ~${baseline.waistCm} cm (look for ~${Math.round(baseline.waistCm + waistEaseTarget.ideal)} cm garment waist).`,
            },
            {
              label: 'Hips / Seat',
              metric: 'No cm provided',
              note: `Your seat/hips measure ~${baseline.hipsCm} cm.`,
            },
            {
              label: 'Inseam / Length',
              metric: 'No cm provided',
              note: `Your estimated ankle-bone inseam is ~${Math.round(baseline.inseamCm)} cm on ${Math.round(baseline.heightCm)} cm height.`,
            },
            {
              label: 'On your build',
              metric: cutLabel,
              note: input.visualNotes?.trim()
                ? `${input.visualNotes.trim()} ${describeBuildSilhouette(baseline, cut, null, null)}`
                : describeBuildSilhouette(baseline, cut, null, null),
            },
          ]
        : [
            {
              label: 'Chest / Pit-to-Pit',
              metric: 'No cm provided',
              note: `Your target garment chest is ~${Math.round(baseline.chestCm + targetEase.ideal)} cm (~${round1((baseline.chestCm + targetEase.ideal) / 2)} cm flat pit-to-pit) for a ${baseline.preference} fit.`,
            },
            {
              label: 'Length / Torso coverage',
              metric: 'No cm provided',
              note: `Mid-hip on your ${Math.round(baseline.heightCm)} cm height is ~${Math.round(baseline.torsoMidHipCm)} cm garment length.`,
            },
            {
              label: 'Shoulder / Sleeve proportion',
              metric: 'No cm provided',
              note:
                cut === 'boxy' || cut === 'oversized'
                  ? `Expect a dropped shoulder seam past your ~${Math.round(baseline.shoulderCm)} cm shoulder span.`
                  : `Look for ~${Math.round(baseline.shoulderCm + (cut === 'slim' ? 0 : 2))} cm shoulder width for a clean seam.`,
            },
            {
              label: 'On your build',
              metric: cutLabel,
              note: input.visualNotes?.trim()
                ? `${input.visualNotes.trim()} ${describeBuildSilhouette(baseline, cut, null, null)}`
                : describeBuildSilhouette(baseline, cut, null, null),
            },
          ];

    return {
      accuracyMode,
      accuracyLabel,
      accuracyCaveat,
      verdict,
      sizeAction,
      breakdown,
      resolvedGarmentChestCm: null,
      resolvedPitToPitCm: null,
      chestEaseCm: null,
    };
  }

  // --- CASE 1.5: Official Height x Weight Matrix Size Guide ---
  if (
    hasHeightWeightBand &&
    garmentChestCm === null &&
    garmentWaistCm === null &&
    garmentHipsCm === null &&
    lengthCm === null &&
    shoulderCm === null &&
    inseamCm === null
  ) {
    const sizeName = input.taggedSize?.trim() ? `Size ${input.taggedSize.trim()}` : 'This size';
    const cutLabel =
      BRAND_CUT_OPTIONS.find((c) => c.value === cut)?.label ?? 'Regular';
    const userH = Math.round(baseline.heightCm);
    const userW = baseline.weightKg != null ? Math.round(baseline.weightKg) : null;
    const wMin = input.weightMinKg != null ? Math.round(input.weightMinKg) : null;
    const wMax = input.weightMaxKg != null ? Math.round(input.weightMaxKg) : null;
    const hMin = input.heightMinCm != null ? Math.round(input.heightMinCm) : null;
    const hMax = input.heightMaxCm != null ? Math.round(input.heightMaxCm) : null;

    const weightRangeStr =
      wMin !== null && wMax !== null
        ? `${wMin}–${wMax} kg`
        : wMin !== null
          ? `${wMin}+ kg`
          : wMax !== null
            ? `≤${wMax} kg`
            : 'See chart';
    const heightRangeStr =
      hMin !== null && hMax !== null
        ? `${hMin}–${hMax} cm`
        : hMin !== null
          ? `${hMin}+ cm`
          : hMax !== null
            ? `≤${hMax} cm`
            : 'See chart';

    let sizeAction: CheckItemFitResult['sizeAction'] = 'keep';
    let verdict = '';
    if (userW !== null && wMax !== null && userW > wMax + 2) {
      sizeAction = 'size_up';
      verdict = `${sizeName} tops out around ${wMax} kg vs your ${userW} kg build. Size up for comfortable room.`;
    } else if (userW !== null && wMin !== null && userW < wMin - 3) {
      sizeAction = 'size_down';
      verdict = `${sizeName} starts at ${wMin} kg vs your ${userW} kg build. Size down unless you want extra drape.`;
    } else if (hMax !== null && userH > hMax + 4) {
      sizeAction = 'size_up';
      verdict = `${sizeName} is graded up to ${hMax} cm vs your ${userH} cm height. Size up for cleaner torso length.`;
    } else {
      verdict = `${sizeName} matches your ${userH} cm${userW ? ` / ${userW} kg` : ''} build on the store's official size chart. Keep ${sizeName}.`;
    }

    const breakdown: BreakdownRow[] = [
      {
        label: 'Store Weight Band',
        metric: `${weightRangeStr}${userW ? ` vs your ${userW} kg` : ''}`,
        note: 'Direct match against the store’s official height-and-weight chart.',
      },
      {
        label: 'Store Height Band',
        metric: `${heightRangeStr} vs your ${userH} cm`,
        note:
          hMax !== null && userH > hMax + 3
            ? `Slightly above ${sizeName}'s height ceiling — expect a slightly higher hem.`
            : `Aligned with ${sizeName}'s intended torso and sleeve proportion.`,
      },
      {
        label: 'Garment cm Specs',
        metric: 'Height × Weight chart only',
        note: `This store publishes a height/weight chart rather than flat cm specs; target ~${Math.round(baseline.chestCm + targetEase.ideal)} cm full chest.`,
      },
      {
        label: 'On your build',
        metric: cutLabel,
        note: input.visualNotes?.trim()
          ? `${input.visualNotes.trim()} ${describeBuildSilhouette(baseline, cut, null, null)}`
          : describeBuildSilhouette(baseline, cut, null, null),
      },
    ];

    return {
      accuracyMode: 'high_measured',
      accuracyLabel: 'High Confidence (Measured Match)',
      accuracyCaveat:
        baseline.source === 'quick_input'
          ? 'Using quick height/weight baseline — save your APTUM Fit Profile for tighter precision.'
          : null,
      verdict,
      sizeAction,
      breakdown,
      resolvedGarmentChestCm: null,
      resolvedPitToPitCm: null,
      chestEaseCm: null,
    };
  }

  // --- CASE 1.75: Bottoms (Pants / Jeans / Trousers / Shorts / Skirts) ---
  if (
    garmentCategory === 'bottom' ||
    (garmentChestCm === null && shoulderCm === null && (garmentWaistCm !== null || garmentHipsCm !== null || inseamCm !== null))
  ) {
    const sizeName = input.taggedSize?.trim() ? `Size ${input.taggedSize.trim()}` : 'This size';
    const waistEase = garmentWaistCm !== null ? round1(garmentWaistCm - baseline.waistCm) : null;
    const hipsEase = garmentHipsCm !== null ? round1(garmentHipsCm - baseline.hipsCm) : null;
    const inseamDiff =
      inseamCm !== null && inseamCm >= 50 ? round1(inseamCm - baseline.inseamCm) : null;

    let sizeAction: CheckItemFitResult['sizeAction'] = 'keep';
    let mainPart = '';
    let tail = '';

    if (waistEase !== null && isBodyGuide) {
      if (waistEase < -2.5) {
        sizeAction = 'size_up';
        mainPart = `${sizeName} waist sits ~${Math.max(1, Math.round(Math.abs(waistEase)))} cm smaller than your ${baseline.waistCm} cm waist`;
        tail = 'Size up so the waistband does not pinch when seated.';
      } else if (waistEase <= 4.0) {
        sizeAction = 'keep';
        mainPart = `${sizeName} matches your ${baseline.waistCm} cm waist cleanly on this brand's scale`;
        tail = `Keep ${sizeName}.`;
      } else {
        sizeAction = 'size_down';
        mainPart = `${sizeName} waist runs ~${Math.max(1, Math.round(waistEase))} cm above your waist`;
        tail = 'Size down 1 unless you want a looser drop-waist drape (or wear a belt).';
      }
    } else if (waistEase !== null) {
      if (waistEase < 0) {
        sizeAction = 'size_up';
        mainPart = `Waist will be ~${Math.max(1, Math.round(waistEaseTarget.min - waistEase))} cm tight`;
        tail = 'Size up for comfortable seated waist room.';
      } else if (waistEase < waistEaseTarget.min) {
        sizeAction = 'size_up';
        mainPart = `Waist runs ~${Math.max(1, Math.round(waistEaseTarget.min - waistEase))} cm snugger than your ${baseline.preference} target`;
        tail = 'Size up if the waistband has no elastic stretch.';
      } else if (waistEase <= waistEaseTarget.max + 0.6) {
        sizeAction = 'keep';
        mainPart = `Waist hits +${Math.round(waistEase)} cm ease right in your ${baseline.preference} zone`;
        tail = 'Keep this size.';
      } else {
        sizeAction = 'size_down';
        mainPart = `Waist runs ~${Math.max(1, Math.round(waistEase - waistEaseTarget.max))} cm roomy`;
        tail = 'Size down for a cleaner waist fit, or wear with a belt.';
      }
    } else if (hipsEase !== null) {
      if (hipsEase < 2) {
        sizeAction = 'size_up';
        mainPart = `Seat / hips will feel tight on your ${baseline.hipsCm} cm hips`;
        tail = 'Size up for comfortable hip movement.';
      } else {
        sizeAction = 'keep';
        mainPart = `Seat / hips provide +${Math.round(hipsEase)} cm room`;
        tail = 'Keep this size.';
      }
    } else {
      mainPart = `${sizeName} length/inseam matched to your ${Math.round(baseline.heightCm)} cm height`;
      tail = 'Waist width was not listed on this chart.';
    }

    // Check hips override if waist looked fine but hips are tight
    if (sizeAction === 'keep' && hipsEase !== null && ((isBodyGuide && hipsEase < -3) || (!isBodyGuide && hipsEase < 2))) {
      sizeAction = 'size_up';
      tail = `Seat / hips run snug against your ${baseline.hipsCm} cm hips — size up for comfort.`;
    }

    const inseamTail =
      inseamDiff !== null
        ? inseamDiff < -4
          ? `; cropped ankle break (~${Math.abs(Math.round(inseamDiff))} cm above ankle)`
          : inseamDiff > 5
            ? `; long inseam (+${Math.round(inseamDiff)} cm stack/hem)`
            : '; clean ankle break'
        : '';

    const verdict = `${mainPart}${inseamTail}. ${tail}`.replace(/\.\./g, '.');

    const waistRow: BreakdownRow =
      garmentWaistCm !== null && waistEase !== null
        ? isBodyGuide
          ? {
              label: 'Waist / Brand scale',
              metric: `${garmentWaistCm} cm guide vs ${baseline.waistCm} cm waist (${waistEase >= 0 ? '+' : ''}${waistEase} cm)`,
              note:
                waistEase < -2.5
                  ? `Below your ${baseline.waistCm} cm waist — expect waistband tightness.`
                  : waistEase <= 4
                    ? `Matches your ${baseline.waistCm} cm waist directly on this brand's official scale.`
                    : `Sits above your ${baseline.waistCm} cm waist — expect extra room.`,
            }
          : {
              label: 'Waist',
              metric: `${garmentWaistCm} cm (${flatWaistCm} cm flat) · ${waistEase >= 0 ? '+' : ''}${waistEase} cm ease`,
              note:
                waistEase < waistEaseTarget.min
                  ? `Snug against your ${baseline.waistCm} cm natural waist (${waistEaseTarget.min}–${waistEaseTarget.max} cm target).`
                  : waistEase <= waistEaseTarget.max + 0.6
                    ? `Sits squarely in your ${waistEaseTarget.min}–${waistEaseTarget.max} cm comfortable waist window.`
                    : `Looser than your ${waistEaseTarget.min}–${waistEaseTarget.max} cm waist window.`,
            }
        : {
            label: 'Waist',
            metric: 'Not listed',
            note: `Your natural waist is ~${baseline.waistCm} cm (~${Math.round(baseline.waistCm / 2.54)}").`,
          };

    const hipsRow: BreakdownRow =
      garmentHipsCm !== null && hipsEase !== null
        ? {
            label: 'Hips / Seat',
            metric: isBodyGuide
              ? `${garmentHipsCm} cm guide vs ${baseline.hipsCm} cm hips (${hipsEase >= 0 ? '+' : ''}${hipsEase} cm)`
              : `${garmentHipsCm} cm (${flatHipsCm} cm flat) · ${hipsEase >= 0 ? '+' : ''}${hipsEase} cm ease`,
            note:
              hipsEase < (isBodyGuide ? -2.5 : 3)
                ? 'Snug across the seat and upper thigh when sitting.'
                : 'Comfortable seat and upper-thigh clearance.',
          }
        : {
            label: 'Hips / Seat',
            metric: 'Not listed',
            note: `Your seat / hips measure ~${baseline.hipsCm} cm.`,
          };

    const lengthRow: BreakdownRow =
      inseamCm !== null
        ? {
            label: 'Inseam / Leg length',
            metric: `${inseamCm} cm inseam vs ~${Math.round(baseline.inseamCm)} cm`,
            note:
              inseamCm < 45
                ? `${inseamCm} cm shorts inseam.`
                : inseamDiff !== null && inseamDiff < -4
                  ? `~${Math.abs(Math.round(inseamDiff))} cm shorter than your ankle-bone inseam (cropped / ankle length).`
                  : inseamDiff !== null && inseamDiff > 5
                    ? `~${Math.round(inseamDiff)} cm longer than ankle-bone — expect shoe stack or quick hemming.`
                    : 'Lands cleanly at the shoe/ankle break on your height.',
          }
        : lengthCm !== null
          ? {
              label: 'Outseam / Total length',
              metric: `${lengthCm} cm total length`,
              note: `Your ankle-bone inseam is ~${Math.round(baseline.inseamCm)} cm on ${Math.round(baseline.heightCm)} cm height.`,
            }
          : {
              label: 'Inseam / Leg length',
              metric: 'Not listed',
              note: `Your ankle-bone inseam is ~${Math.round(baseline.inseamCm)} cm on ${Math.round(baseline.heightCm)} cm height.`,
            };

    const buildRow: BreakdownRow = {
      label: 'On your build',
      metric: BRAND_CUT_OPTIONS.find((c) => c.value === cut)?.label ?? 'Regular',
      note: input.visualNotes?.trim()
        ? `${input.visualNotes.trim()} Clean proportion check for your ${Math.round(baseline.heightCm)} cm height.`
        : `Proportion check for your ${Math.round(baseline.heightCm)} cm frame and ${baseline.preference} fit preference.`,
    };

    return {
      accuracyMode: 'high_measured',
      accuracyLabel: 'High Confidence (Measured Match)',
      accuracyCaveat,
      verdict,
      sizeAction,
      breakdown: [waistRow, hipsRow, lengthRow, buildRow],
      resolvedGarmentChestCm: null,
      resolvedPitToPitCm: null,
      chestEaseCm: null,
    };
  }

  // --- CASE 2: Tops, Outerwear, and Dresses (High Confidence Numeric Comparison) ---
  const chestEaseCm =
    garmentChestCm !== null ? round1(garmentChestCm - baseline.chestCm) : null;
  const lengthInfo =
    lengthCm !== null && garmentCategory !== 'dress'
      ? classifyLengthDrop(lengthCm, baseline)
      : null;
  const shoulderDeltaCm =
    shoulderCm !== null ? round1(shoulderCm - baseline.shoulderCm) : null;

  // Build blunt 1-line verdict
  let chestVerdictPart = '';
  let sizeAction: CheckItemFitResult['sizeAction'] = 'keep';
  let actionTail = '';

  if (chestEaseCm !== null && isBodyGuide) {
    const sizeName = input.taggedSize?.trim() ? `Size ${input.taggedSize.trim()}` : 'This size';
    const cutLabel =
      BRAND_CUT_OPTIONS.find((c) => c.value === cut)?.label.toLowerCase() ?? 'regular';
    if (chestEaseCm < -3.5) {
      const deficit = Math.max(1, Math.round(Math.abs(chestEaseCm)));
      chestVerdictPart = `${sizeName} runs ~${deficit} cm smaller than your ${baseline.chestCm} cm chest on this brand's scale`;
      sizeAction = 'size_up';
      actionTail = `Size up for a comfortable ${targetEase.label} fit.`;
    } else if (chestEaseCm <= 4.5) {
      chestVerdictPart = `${sizeName} matches your ${baseline.chestCm} cm chest cleanly on this brand's scale`;
      sizeAction = 'keep';
      actionTail =
        cut === 'oversized' || cut === 'boxy'
          ? `Keep ${sizeName} for the intended ${cutLabel} drape.`
          : `Keep ${sizeName}.`;
    } else if (chestEaseCm <= 9.5) {
      const extra = Math.max(1, Math.round(chestEaseCm));
      chestVerdictPart = `${sizeName} is cut ~${extra} cm above your chest on this brand's scale`;
      sizeAction =
        baseline.preference === 'relaxed' || baseline.preference === 'oversized'
          ? 'keep'
          : 'size_down';
      actionTail =
        sizeAction === 'keep'
          ? `Good pick if you want extra ${targetEase.label} room.`
          : `Size down 1 for a closer ${targetEase.label} fit.`;
    } else {
      const extra = Math.max(1, Math.round(chestEaseCm));
      chestVerdictPart = `${sizeName} is ~${extra} cm wider than your chest on this brand's scale`;
      sizeAction = 'size_down';
      actionTail = 'Size down unless you want a heavily oversized drape.';
    }
  } else if (chestEaseCm !== null) {
    const easeArticle = targetEase.label === 'oversized' ? 'an' : 'a';
    if (chestEaseCm < 2) {
      const deficit = Math.max(1, Math.round(targetEase.min - chestEaseCm));
      chestVerdictPart = `Chest will be ~${deficit} cm tight`;
      sizeAction = 'size_up';
      actionTail = `Size up for ${easeArticle} ${targetEase.label} drape.`;
    } else if (chestEaseCm < targetEase.min) {
      const deficit = Math.max(1, Math.round(targetEase.min - chestEaseCm));
      chestVerdictPart = `Chest runs ~${deficit} cm snugger than your ${targetEase.label} target`;
      sizeAction = 'size_up';
      actionTail = `Size up for ${easeArticle} ${targetEase.label} drape.`;
    } else if (chestEaseCm <= targetEase.max + 0.6) {
      chestVerdictPart = `Chest hits +${Math.round(chestEaseCm)} cm ease right in your ${targetEase.label} zone`;
      sizeAction = 'keep';
      actionTail = 'Keep this size.';
    } else if (chestEaseCm <= targetEase.max + 7) {
      const extra = Math.max(1, Math.round(chestEaseCm - targetEase.max));
      chestVerdictPart = `Chest runs ~${extra} cm roomier than your ${targetEase.label} target`;
      sizeAction = cut === 'boxy' || cut === 'oversized' ? 'keep' : 'size_down';
      actionTail =
        cut === 'boxy' || cut === 'oversized'
          ? 'Keep for the intended roomy cut, or size down for a cleaner drape.'
          : `Size down for a closer ${targetEase.label} fit.`;
    } else {
      const extra = Math.max(1, Math.round(chestEaseCm - targetEase.max));
      chestVerdictPart = `Chest will feel ~${extra} cm oversized`;
      sizeAction = 'size_down';
      actionTail = 'Size down unless you want an exaggerated boxy drape.';
    }
  } else if (shoulderDeltaCm !== null) {
    if (shoulderDeltaCm < -1.5) {
      chestVerdictPart = `Shoulders run ~${Math.abs(Math.round(shoulderDeltaCm))} cm narrow`;
      sizeAction = 'size_up';
      actionTail = 'Size up to avoid pulling at the shoulder seam.';
    } else if (shoulderDeltaCm <= 4) {
      chestVerdictPart = 'Shoulder seam sits cleanly on your frame';
      sizeAction = 'keep';
      actionTail = 'Chest width was not listed on this chart.';
    } else {
      chestVerdictPart = `Dropped shoulder (+${Math.round(shoulderDeltaCm)} cm past seam)`;
      sizeAction = 'keep';
      actionTail = 'Expect a relaxed sleeve drop.';
    }
  } else if (lengthInfo) {
    chestVerdictPart = `Length hits ${lengthInfo.shortZone}`;
    sizeAction = 'keep';
    actionTail = 'Chest width was not listed on this chart.';
  }

  // Tight waist/hip guard on dresses
  if (garmentCategory === 'dress' && sizeAction === 'keep') {
    const dressWaistEase = garmentWaistCm !== null ? round1(garmentWaistCm - baseline.waistCm) : null;
    const dressHipsEase = garmentHipsCm !== null ? round1(garmentHipsCm - baseline.hipsCm) : null;
    if (dressWaistEase !== null && dressWaistEase < (isBodyGuide ? -3 : 0.5)) {
      sizeAction = 'size_up';
      actionTail = `Waist runs tight against your ${baseline.waistCm} cm waist — size up for clean movement.`;
    } else if (dressHipsEase !== null && dressHipsEase < (isBodyGuide ? -3 : 2)) {
      sizeAction = 'size_up';
      actionTail = `Hips run snug against your ${baseline.hipsCm} cm hips — size up for clean drape.`;
    }
  }

  const lengthTooShort =
    lengthCm !== null &&
    cut !== 'cropped' &&
    garmentCategory !== 'dress' &&
    lengthCm - baseline.torsoMidHipCm < (baseline.heightCm >= 188 ? -3.0 : -4.5);

  if (lengthTooShort && sizeAction === 'keep') {
    const shortBy = Math.max(1, Math.round(baseline.torsoMidHipCm - lengthCm!));
    sizeAction = 'size_up';
    actionTail = `Hem runs ~${shortBy} cm short for your ${Math.round(baseline.heightCm)} cm height — size up for clean torso coverage.`;
  }

  const lengthVerdictPart =
    lengthInfo && (chestEaseCm !== null || shoulderDeltaCm !== null)
      ? `; length hits ${lengthInfo.shortZone}`
      : '';

  const verdict = `${chestVerdictPart}${lengthVerdictPart}. ${actionTail}`.replace(/\.\./g, '.');

  // Breakdown rows (4 compact rows)
  const chestRow: BreakdownRow =
    garmentChestCm !== null && chestEaseCm !== null
      ? isBodyGuide
        ? {
            label: 'Chest / Brand scale',
            metric: `${garmentChestCm} cm guide vs ${baseline.chestCm} cm chest (${chestEaseCm >= 0 ? '+' : ''}${chestEaseCm} cm)`,
            note:
              chestEaseCm < -3.5
                ? `This size's body guide sits below your ${baseline.chestCm} cm chest — expect tightness across the chest.`
                : chestEaseCm <= 4.5
                  ? `Matches your ${baseline.chestCm} cm chest directly on this brand's official body scale.`
                  : `Sits above your ${baseline.chestCm} cm chest on the brand's body scale — expect extra room.`,
          }
        : {
            label: 'Chest / Pit-to-Pit',
            metric: `${garmentChestCm} cm (${pitToPitCm} cm flat) · ${chestEaseCm >= 0 ? '+' : ''}${chestEaseCm} cm ease`,
            note:
              chestEaseCm < targetEase.min
                ? `Below your ${targetEase.min}–${targetEase.max} cm ${targetEase.label} ease range on a ${baseline.chestCm} cm chest.`
                : chestEaseCm <= targetEase.max + 0.6
                  ? `Sits squarely inside your ${targetEase.min}–${targetEase.max} cm ${targetEase.label} ease range.`
                  : `Above your ${targetEase.min}–${targetEase.max} cm ${targetEase.label} ease range — expect looser body volume.`,
          }
      : {
          label: 'Chest / Pit-to-Pit',
          metric: 'Not listed',
          note: `Target ~${Math.round(baseline.chestCm + targetEase.ideal)} cm full (~${round1((baseline.chestCm + targetEase.ideal) / 2)} cm flat) for ${targetEase.label} fit.`,
        };

  const lengthRow: BreakdownRow =
    garmentCategory === 'dress' && lengthCm !== null
      ? {
          label: 'Dress Length',
          metric: `${lengthCm} cm`,
          note:
            lengthCm < baseline.heightCm * 0.54
              ? `Mini hem (~${lengthCm} cm) on your ${Math.round(baseline.heightCm)} cm height.`
              : lengthCm < baseline.heightCm * 0.72
                ? `Midi hem (~${lengthCm} cm) landing near knee/mid-calf on ${Math.round(baseline.heightCm)} cm height.`
                : `Maxi length (~${lengthCm} cm) on ${Math.round(baseline.heightCm)} cm height.`,
        }
      : lengthCm !== null && lengthInfo
        ? {
            label: 'Length / Torso coverage',
            metric: `${lengthCm} cm · ${lengthInfo.shortZone}`,
            note: lengthInfo.detail,
          }
        : {
            label: 'Length / Torso coverage',
            metric: 'Not listed',
            note: `Mid-hip sits near ~${Math.round(baseline.torsoMidHipCm)} cm on your ${Math.round(baseline.heightCm)} cm height.`,
          };

  const shoulderRow: BreakdownRow =
    garmentCategory === 'dress' && garmentWaistCm !== null
      ? {
          label: 'Waist / Hips',
          metric:
            garmentHipsCm !== null
              ? `${garmentWaistCm} cm waist · ${garmentHipsCm} cm hips`
              : `${garmentWaistCm} cm waist vs ${baseline.waistCm} cm`,
          note: `Compared against your ~${baseline.waistCm} cm waist and ~${baseline.hipsCm} cm hips.`,
        }
      : shoulderCm !== null && shoulderDeltaCm !== null
        ? {
            label: 'Shoulder / Sleeve proportion',
            metric: `${shoulderCm} cm vs ${baseline.shoulderCm} cm · ${shoulderDeltaCm >= 0 ? '+' : ''}${shoulderDeltaCm} cm`,
            note:
              shoulderDeltaCm < -1.5
                ? 'Seam pulls slightly inward — sleeves may feel tight across the upper back.'
                : shoulderDeltaCm <= 2.5
                  ? 'Crisp natural shoulder seam right on the shoulder bone.'
                  : shoulderDeltaCm <= 6
                    ? 'Soft relaxed drop (~2–3 cm off each shoulder) for easy sleeve drape.'
                    : 'Pronounced drop-shoulder seam — sleeves will hang wider and lower on the upper arm.',
          }
        : {
            label: 'Shoulder / Sleeve proportion',
            metric: 'Not listed',
            note:
              chestEaseCm !== null && chestEaseCm >= 18
                ? 'Wide chest ease typically pairs with a slightly dropped shoulder seam.'
                : `Your natural shoulder width is ~${Math.round(baseline.shoulderCm)} cm.`,
          };

  const buildRow: BreakdownRow = {
    label: 'On your build',
    metric: BRAND_CUT_OPTIONS.find((c) => c.value === cut)?.label ?? 'Regular',
    note: describeBuildSilhouette(baseline, cut, chestEaseCm, lengthInfo?.shortZone ?? null),
  };

  return {
    accuracyMode,
    accuracyLabel,
    accuracyCaveat,
    verdict,
    sizeAction,
    breakdown: [chestRow, lengthRow, shoulderRow, buildRow],
    resolvedGarmentChestCm: garmentChestCm,
    resolvedPitToPitCm: pitToPitCm,
    chestEaseCm,
  };
}
