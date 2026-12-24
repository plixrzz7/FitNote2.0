import {
  type EaseRangeCm,
  type EaseWindowSpec,
  FABRIC_EASE_WINDOWS,
  type FabricStretchClass,
  type LayeringLevel,
  type LockFitPreference,
  type MeasurementLock,
  TAILORING_EASE_TABLES,
  toLockFitPreference,
  validateAnthropometricProportions,
} from './seedFitBaselines.ts';
import {
  type CrossBrandEquivalentResult,
  type DynamicBrandOffsetState,
  getBrandOffset,
  getCrossBrandSizeEquivalents,
  translateSizeAcrossBrands,
} from './brandCalibration.ts';
import { evaluateGarmentSilhouette } from './silhouetteEngine.ts';
import type {
  BodyComparisonOutcome,
  BodyComparisonRow,
  FitPreference,
  FitProfile,
  Product,
} from '../types/fitnote.ts';

export type FitZoneStatus = 'tight' | 'snug' | 'ideal' | 'relaxed' | 'loose';

export interface ZoneEaseDetail {
  zone: 'Chest' | 'Bust' | 'Waist' | 'Hips' | 'Shoulder' | 'Bicep';
  garmentCm: number;
  bodyCm: number;
  easeCm: number; // finished_garment_cm - user_body_cm
  targetRangeCm?: [number, number];
  status: FitZoneStatus;
  note: string;
}

/**
 * Gold-standard single Aptum Fit Verdict returned for any catalog product, pasted URL,
 * or B2B partner store embed widget.
 */
export interface AptumFitVerdict {
  recommendedSize: string;
  alternateSize: string | null;
  confidenceScore: number; // 0..100
  zoneDeltas: ZoneEaseDetail[];
  plainEnglishWhy: string;
  warnings: string[];
  silhouetteMatchScore: number; // 0..100
  silhouetteInsight: string;
  crossBrandSummary: string;
  fabricClass: FabricStretchClass;
  fabricLabel: string;
  layering: LayeringLevel;
}

export interface UniversalGarmentSpec {
  brand: string;
  title?: string;
  category:
    | 'Tops'
    | 'Button-ups'
    | 'Outerwear'
    | 'Trousers'
    | 'Shorts'
    | 'Skirts'
    | 'Dresses'
    | 'Bottoms';
  garmentCut?: 'fitted' | 'regular' | 'straight' | 'relaxed' | 'wide_leg' | 'oversized';
  fabricType?: 'woven' | 'knit_tee' | 'knit_hoodie' | 'denim' | 'athletic';
  fabricText?: string;
  fabricStretchPct?: number; // 0..40; negative ease allowed ONLY when >= 20%
  is100CottonNonPreShrunk?: boolean;
  layering?: LayeringLevel;
  availableSizes?: string[];
}

export interface GarmentFitEvaluation {
  recommendedSize: string | null;
  alternateSize: string | null;
  evaluatedSize: string | null;
  sizeShiftedByEngine: boolean;
  fabricClass: FabricStretchClass;
  fabricSpec: EaseWindowSpec;
  fitPreference: FitPreference;
  zoneDeltas: ZoneEaseDetail[];
  zoneSummary: string;
  compactEaseCue: string;
  plainEnglishWhy: string;
  warnings: string[];
  silhouetteMatchScore: number;
  silhouetteInsight: string;
  fitVerdict: 'tight' | 'ideal' | 'relaxed' | 'loose';
  fitAlertHeadline: string | null;
  confidenceScore: number; // 0..100
  sanityScore: number; // 0..100
  sanityWarnings: string[];
  friendlySanityPrompts: string[];
  crossBrand: CrossBrandEquivalentResult | null;
  feedbackSampleCount: number;
}

const STANDARD_LADDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL'] as const;

/**
 * Supports prompt alias 'slim' alongside FitProfile['preference'] ('fitted').
 */
export function normalizeFitPreference(pref: FitPreference | LockFitPreference | undefined): FitPreference {
  if (pref === 'slim' || pref === 'fitted') return 'fitted';
  if (pref === 'relaxed') return 'relaxed';
  if (pref === 'oversized') return 'oversized';
  return 'regular';
}

/**
 * Classifies fabric & garment construction into one of 6 calibrated ISO ease windows.
 * Structured/woven non-stretch and rigid denim get tighter tolerance windows so
 * "Small / Tight" warnings fire sooner than on stretch jersey or athletic knits.
 */
export function classifyFabricStretch(
  fabric: string | undefined,
  category: string,
  title: string,
  stretchInfo?: string,
  explicitStretchPct?: number
): FabricStretchClass {
  const text = `${fabric ?? ''} ${title} ${category} ${stretchInfo ?? ''}`.toLowerCase();

  const hasElastanePct = /(\d+(?:\.\d+)?)\s*%\s*(?:elastane|spandex|lycra)/i.exec(text);
  const elastanePct =
    explicitStretchPct !== undefined
      ? explicitStretchPct
      : hasElastanePct
        ? Number.parseFloat(hasElastanePct[1])
        : 0;

  if (
    elastanePct >= 20 ||
    (explicitStretchPct === undefined &&
      (elastanePct >= 8 ||
        /legging|yoga|compression|activewear|4-way stretch|performance knit|sports bra|align|swiftly|seamless/i.test(
          text
        )))
  ) {
    return 'athletic_stretch';
  }

  const isExplicitNonStretch =
    /non[- ]?stretch|no[- ]?stretch|zero[- ]?stretch|\brigid\b|100%\s*cotton\s*denim/i.test(text);

  if (/denim|jean|jort|selvedge|501|505|511|555|90s jean|baggy jean|straight jean/i.test(text)) {
    if (isExplicitNonStretch && elastanePct < 2) {
      return 'denim_rigid';
    }
    return elastanePct >= 2 || /stretch denim|comfort stretch/i.test(text)
      ? 'stretch_woven'
      : 'denim_rigid';
  }

  if (
    /hoodie|sweatshirt|fleece|french terry|crewneck sweat|track top|sherpa|pullover knit/i.test(text)
  ) {
    return 'heavy_fleece';
  }

  if (
    /oxford|poplin|linen|silk|satin|twill|chino|tailored|trouser|blazer|suit|trench|woven|non-stretch|button-up|button up|button-down|dress shirt|pencil skirt|pleated skirt|structured/i.test(
      text
    )
  ) {
    if (
      !isExplicitNonStretch &&
      (elastanePct >= 2 || /stretch twill|stretch poplin|stretch chino|\bflex\b/i.test(text))
    ) {
      return 'stretch_woven';
    }
    return 'woven_non_stretch';
  }

  if (
    !isExplicitNonStretch &&
    (elastanePct >= 2 || /stretch|flex|elastane|spandex|lycra/i.test(text))
  ) {
    return category === 'Tops' || category === 'Dresses' ? 'knit_jersey' : 'stretch_woven';
  }

  if (
    /jersey|cotton tee|t-shirt|\btee\b|tank|camisole|ribbed|polo|henley|cardigan|sweater|knit|mesh/i.test(
      text
    )
  ) {
    return 'knit_jersey';
  }

  if (category === 'Button-ups' || category === 'Outerwear') return 'woven_non_stretch';
  if (category === 'Trousers' || category === 'Shorts' || category === 'Skirts' || category === 'Bottoms') {
    return 'stretch_woven';
  }
  return 'knit_jersey';
}

export function estimateFabricStretchPct(
  fabricClass: FabricStretchClass,
  fabricText?: string,
  explicitStretchPct?: number
): number {
  if (explicitStretchPct !== undefined && Number.isFinite(explicitStretchPct)) {
    return Math.max(0, Math.min(45, explicitStretchPct));
  }
  const m = /(\d+(?:\.\d+)?)\s*%\s*(?:elastane|spandex|lycra)/i.exec(fabricText ?? '');
  if (m) {
    const pct = Number.parseFloat(m[1]);
    // 5% elastane in a knit yields ~18–22% mechanical garment stretch; 15%+ yields 30%+
    if (fabricClass === 'athletic_stretch' || pct >= 8) return Math.min(40, Math.max(20, pct * 2));
    return Math.min(18, Math.max(4, pct * 2.5));
  }
  const [low, high] = FABRIC_EASE_WINDOWS[fabricClass].stretchPctRange;
  return Math.round((low + high) / 2);
}

export function isCottonShrinkageRisk(
  fabricText: string | undefined,
  fabricClass: FabricStretchClass,
  explicitFlag?: boolean
): boolean {
  if (explicitFlag !== undefined) return explicitFlag;
  const text = (fabricText ?? '').toLowerCase();
  if (/pre[- ]?shrunk|sanforized|mercerized/i.test(text)) return false;
  if (/100%\s*(?:organic\s+)?cotton|pure\s+cotton|raw\s+denim|selvedge/i.test(text)) {
    return (
      fabricClass === 'woven_non_stretch' ||
      fabricClass === 'denim_rigid' ||
      fabricClass === 'knit_jersey'
    );
  }
  return false;
}

/**
 * Resolves exact ISO tailoring ease range (min / ideal / max cm) for chest, bicep, waist,
 * and hips given fabric class, stretch %, fit preference, cut, and layering level.
 */
export function resolveTargetEaseRanges(params: {
  category: string;
  fabricClass: FabricStretchClass;
  stretchPct: number;
  fitPref: LockFitPreference;
  garmentCut?: UniversalGarmentSpec['garmentCut'];
  layering?: LayeringLevel;
  title?: string;
}): {
  chest: EaseRangeCm;
  bicep: EaseRangeCm;
  waist: EaseRangeCm;
  hip: EaseRangeCm;
} {
  const { category, fabricClass, stretchPct, fitPref, garmentCut, title } = params;
  const isWoven =
    fabricClass === 'woven_non_stretch' ||
    fabricClass === 'denim_rigid' ||
    fabricClass === 'stretch_woven';
  const isHoodie =
    fabricClass === 'heavy_fleece' || /hoodie|sweatshirt|fleece/i.test(title ?? '');
  const isOuterwear = category === 'Outerwear' || /jacket|blazer|coat|overshirt|parka/i.test(title ?? '');

  // Default layering adjustment when outerwear is evaluated
  const effectiveLayering: LayeringLevel =
    params.layering ??
    (isOuterwear
      ? /parka|coat|puffer|wool/i.test(title ?? '')
        ? 'heavy_outerwear'
        : 'mid_layer'
      : 'none');
  const layerAdd = TAILORING_EASE_TABLES.layeringCm[effectiveLayering];

  // Chest ease: enforce strict negative-ease rule (only >= 20% stretch AND never on wovens)
  let baseChest: EaseRangeCm;
  if (isWoven) {
    baseChest = TAILORING_EASE_TABLES.wovenTops.chest[fitPref];
  } else if (isHoodie) {
    baseChest = TAILORING_EASE_TABLES.knitHoodies.chest[fitPref];
  } else {
    baseChest =
      stretchPct >= 20
        ? TAILORING_EASE_TABLES.knitTees.chestHighStretch[fitPref]
        : TAILORING_EASE_TABLES.knitTees.chestStandardStretch[fitPref];
  }

  // Never allow negative ease on woven fabrics
  const chestMin = isWoven ? Math.max(5.0, baseChest.min) : stretchPct >= 20 ? baseChest.min : Math.max(0.5, baseChest.min);

  const chest: EaseRangeCm = {
    min: chestMin + layerAdd.min,
    ideal: baseChest.ideal + layerAdd.ideal,
    max: baseChest.max + layerAdd.max,
  };

  const baseBicep = TAILORING_EASE_TABLES.wovenTops.bicep[fitPref];
  const bicep: EaseRangeCm = {
    min: (isWoven ? baseBicep.min : Math.max(1.5, baseBicep.min - 2.0)) + layerAdd.min * 0.4,
    ideal: (isWoven ? baseBicep.ideal : baseBicep.ideal - 1.5) + layerAdd.ideal * 0.4,
    max: baseBicep.max + layerAdd.max * 0.4,
  };

  // Bottoms: fitted / straight / wide-leg
  const cutLower = (garmentCut ?? '').toLowerCase();
  const titleLower = (title ?? '').toLowerCase();
  const isWideLeg =
    cutLower === 'wide_leg' ||
    cutLower === 'oversized' ||
    fitPref === 'oversized' ||
    /wide[- ]?leg|baggy|pull-on|palazzo|barrel|elastic waist/i.test(titleLower);
  const isFittedBottom =
    !isWideLeg &&
    (cutLower === 'fitted' ||
      fitPref === 'slim' ||
      /slim|skinny|tailored|pencil/i.test(titleLower));

  const bottomTable = isWideLeg
    ? TAILORING_EASE_TABLES.bottoms.wideLeg
    : isFittedBottom
      ? TAILORING_EASE_TABLES.bottoms.fitted
      : TAILORING_EASE_TABLES.bottoms.straight;

  // High-stretch active bottoms (>=20% stretch) permit negative ease safely
  const allowNegativeBottom = !isWoven && stretchPct >= 20;
  const waist: EaseRangeCm = allowNegativeBottom
    ? { min: -2.0, ideal: 0.5, max: 4.5 }
    : bottomTable.waist;
  const hip: EaseRangeCm = allowNegativeBottom
    ? { min: -2.0, ideal: 1.5, max: 6.5 }
    : bottomTable.hip;

  return { chest, bicep, waist, hip };
}

function classifyZoneStatus(
  easeCm: number,
  range: EaseRangeCm
): FitZoneStatus {
  if (easeCm < range.min - 0.3) return 'tight';
  if (easeCm < range.ideal - Math.max(1.4, (range.ideal - range.min) * 0.65)) return 'snug';
  if (easeCm <= range.max) return 'ideal';
  if (easeCm <= range.max + 4.5) return 'relaxed';
  return 'loose';
}

function formatSignedCm(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  if (Math.abs(rounded) < 0.35) return '0 cm';
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded)} cm`;
}

/**
 * Runs Dynamic Real-World Tailoring Checks:
 * 1) Seated expansion warning for rigid/non-stretch bottoms (< 2.5 cm waist OR < 4.5 cm hip ease)
 * 2) Post-wash shrinkage warning for 100% cotton / non-pre-shrunk garments near lower ease bound (~2–3% = 1.5–2 cm)
 * 3) Negative ease safety check on non-stretch wovens
 */
export function buildRealWorldWarnings(params: {
  zones: ZoneEaseDetail[];
  category: string;
  fabricClass: FabricStretchClass;
  stretchPct: number;
  cottonShrinkRisk: boolean;
  chestRange: EaseRangeCm;
  waistRange: EaseRangeCm;
}): string[] {
  const { zones, category, fabricClass, stretchPct, cottonShrinkRisk, chestRange, waistRange } = params;
  const warnings: string[] = [];
  const isLower =
    category === 'Trousers' ||
    category === 'Shorts' ||
    category === 'Skirts' ||
    category === 'Bottoms';
  const isRigidBottom =
    isLower && (fabricClass === 'denim_rigid' || fabricClass === 'woven_non_stretch' || stretchPct < 5);

  const waistZone = zones.find((z) => z.zone === 'Waist');
  const hipZone = zones.find((z) => z.zone === 'Hips');
  const chestZone = zones.find((z) => z.zone === 'Chest' || z.zone === 'Bust');

  if (isRigidBottom) {
    const lowWaist = waistZone && waistZone.easeCm < 2.5;
    const lowHip = hipZone && hipZone.easeCm < 4.5;
    if (lowWaist || lowHip) {
      const triggerText =
        lowWaist && lowHip
          ? `waist (${formatSignedCm(waistZone.easeCm)}) and hip (${formatSignedCm(hipZone.easeCm)})`
          : lowWaist
            ? `waist (${formatSignedCm(waistZone!.easeCm)})`
            : `hip (${formatSignedCm(hipZone!.easeCm)})`;
      warnings.push(
        `Seated expansion alert: non-stretch fabric with limited ${triggerText} ease will feel tight when sitting — consider sizing up.`
      );
    }
  }

  if (cottonShrinkRisk) {
    const nearChestFloor = chestZone && chestZone.easeCm <= chestRange.min + 2.0;
    const nearWaistFloor = isLower && waistZone && waistZone.easeCm <= waistRange.min + 1.8;
    if (nearChestFloor || nearWaistFloor) {
      warnings.push(
        'Post-wash shrinkage risk: 100% cotton sits near the lower wearing-ease bound and may shrink 2–3% (~1.5–2 cm) after washing. Cold wash & hang dry or size up.'
      );
    }
  }

  const isWoven = fabricClass === 'woven_non_stretch' || fabricClass === 'denim_rigid';
  if (isWoven && chestZone && chestZone.easeCm < 0) {
    warnings.push('Negative ease detected on non-stretch woven fabric — garment will not fasten comfortably.');
  }

  return warnings;
}

function buildPlainEnglishWhy(params: {
  recommendedSize: string;
  category: string;
  fitPref: LockFitPreference;
  zones: ZoneEaseDetail[];
  warnings: string[];
  fabricClass: FabricStretchClass;
  alternateSize: string | null;
}): string {
  const { recommendedSize, category, fitPref, zones, warnings, fabricClass, alternateSize } = params;
  const isLower =
    category === 'Trousers' ||
    category === 'Shorts' ||
    category === 'Skirts' ||
    category === 'Bottoms';
  const prefWord =
    fitPref === 'slim'
      ? 'tailored slim'
      : fitPref === 'relaxed'
        ? 'relaxed'
        : fitPref === 'oversized'
          ? 'roomy oversized'
          : 'balanced regular';

  if (warnings.some((w) => w.startsWith('Seated expansion'))) {
    return `Fits standing, though seated waist/hip room is snug — ${alternateSize ? `size ${alternateSize} gives easier sitting room.` : 'expect a firm hold when seated.'}`;
  }

  if (isLower) {
    const w = zones.find((z) => z.zone === 'Waist');
    const h = zones.find((z) => z.zone === 'Hips');
    if (w && h && w.easeCm >= 2.5 && h.easeCm >= 4.5) {
      return `Fits standing and sitting comfortably with your preferred ${prefWord} drape.`;
    }
    return `Matches your waist and hip profile cleanly for a ${prefWord} fit.`;
  }

  const chest = zones.find((z) => z.zone === 'Chest' || z.zone === 'Bust');
  if (chest && chest.status === 'tight') {
    return `Runs snug across the chest for ${FABRIC_EASE_WINDOWS[fabricClass].label.toLowerCase()} — ${alternateSize ? `consider ${alternateSize} for easier movement.` : 'expect a close fit.'}`;
  }

  return `Size ${recommendedSize} hits your ${prefWord} ease sweet spot across chest, shoulders, and sleeves.`;
}

function formatZoneSummary(zones: ZoneEaseDetail[]): string {
  if (zones.length === 0) return 'Official chart matched';
  return zones
    .slice(0, 3)
    .map((z) => {
      if (z.zone === 'Shoulder' && Math.abs(z.easeCm) <= 0.6) {
        return 'Shoulder: exact match';
      }
      return `${z.zone}: ${formatSignedCm(z.easeCm)} ease (${z.note})`;
    })
    .join(' | ');
}

function buildRowZoneDeltas(
  row: BodyComparisonRow,
  product: Product,
  lock: MeasurementLock,
  fabricSpec: EaseWindowSpec,
  ranges: ReturnType<typeof resolveTargetEaseRanges>,
  brandOffset: { chestOffsetCm: number; waistOffsetCm: number; hipsOffsetCm: number; shoulderOffsetCm: number },
  primaryAxes: ('chest' | 'waist' | 'hips')[]
): ZoneEaseDetail[] {
  const zones: ZoneEaseDetail[] = [];
  const prefLabel =
    lock.fitPreference === 'slim'
      ? 'Slim fit'
      : lock.fitPreference === 'relaxed'
        ? 'Relaxed fit'
        : lock.fitPreference === 'oversized'
          ? 'Oversized fit'
          : 'Regular fit';

  // Standard manufacturer finished-garment allowance above body-chart midpoint
  const isWoven =
    fabricSpec.id === 'woven_non_stretch' ||
    fabricSpec.id === 'denim_rigid' ||
    fabricSpec.id === 'stretch_woven';
  const isHoodie = fabricSpec.id === 'heavy_fleece';
  const garmentPatternChestEase = isWoven
    ? 9.0
    : isHoodie
      ? 12.0
      : fabricSpec.id === 'athletic_stretch'
        ? 1.0
        : 4.5;
  const garmentPatternWaistEase = fabricSpec.id === 'denim_rigid' ? 2.5 : isWoven ? 3.0 : 3.5;
  const garmentPatternHipEase = isWoven ? 7.5 : 5.5;

  const chartEaseBase = {
    chest: garmentPatternChestEase + brandOffset.chestOffsetCm * 0.45,
    waist: garmentPatternWaistEase + brandOffset.waistOffsetCm * 0.45,
    hips: garmentPatternHipEase + brandOffset.hipsOffsetCm * 0.45,
  };

  if (row.chest_cm !== null && primaryAxes.includes('chest')) {
    const garmentChest = Math.round((row.chest_cm + chartEaseBase.chest) * 10) / 10;
    const ease = Math.round((garmentChest - lock.chest) * 10) / 10;
    const status = classifyZoneStatus(ease, ranges.chest);
    const label: ZoneEaseDetail['zone'] = product.gender_context === 'Men' ? 'Chest' : 'Bust';
    zones.push({
      zone: label,
      garmentCm: garmentChest,
      bodyCm: lock.chest,
      easeCm: ease,
      targetRangeCm: [ranges.chest.min, ranges.chest.max],
      status,
      note:
        status === 'tight'
          ? 'Small / tight'
          : status === 'snug'
            ? 'Trim fit'
            : status === 'ideal'
              ? prefLabel
              : status === 'relaxed'
                ? 'Roomy drape'
                : 'Runs large',
    });
  }

  if (row.waist_cm !== null && primaryAxes.includes('waist')) {
    const garmentWaist = Math.round((row.waist_cm + chartEaseBase.waist) * 10) / 10;
    const ease = Math.round((garmentWaist - lock.waist) * 10) / 10;
    const status = classifyZoneStatus(ease, ranges.waist);
    zones.push({
      zone: 'Waist',
      garmentCm: garmentWaist,
      bodyCm: lock.waist,
      easeCm: ease,
      targetRangeCm: [ranges.waist.min, ranges.waist.max],
      status,
      note:
        status === 'tight'
          ? 'Small / tight'
          : status === 'snug'
            ? 'Snug hold'
            : status === 'ideal'
              ? prefLabel
              : status === 'relaxed'
                ? 'Easy waist'
                : 'Loose waist',
    });
  }

  if (row.hips_cm !== null && primaryAxes.includes('hips')) {
    const garmentHips = Math.round((row.hips_cm + chartEaseBase.hips) * 10) / 10;
    const ease = Math.round((garmentHips - lock.hip) * 10) / 10;
    const status = classifyZoneStatus(ease, ranges.hip);
    zones.push({
      zone: 'Hips',
      garmentCm: garmentHips,
      bodyCm: lock.hip,
      easeCm: ease,
      targetRangeCm: [ranges.hip.min, ranges.hip.max],
      status,
      note:
        status === 'tight'
          ? 'Small / tight'
          : status === 'snug'
            ? 'Contoured'
            : status === 'ideal'
              ? prefLabel
              : status === 'relaxed'
                ? 'Relaxed seat'
                : 'Roomy hips',
    });
  }

  const isUpper =
    product.category === 'Tops' ||
    product.category === 'Button-ups' ||
    product.category === 'Outerwear' ||
    product.category === 'Dresses';

  if (isUpper && row.chest_cm !== null) {
    const isWomen = product.gender_context === 'Women';
    const estGarmentShoulder =
      Math.round(
        ((isWomen ? 20.6 + row.chest_cm * 0.214 : 22.8 + row.chest_cm * 0.236) +
          brandOffset.shoulderOffsetCm * 0.45 +
          (lock.fitPreference === 'oversized' ? 2.4 : lock.fitPreference === 'relaxed' ? 1.1 : 0)) *
          10
      ) / 10;
    const shoulderEase = Math.round((estGarmentShoulder - lock.shoulderWidth) * 10) / 10;
    const shoulderStatus: FitZoneStatus =
      shoulderEase < -1.2
        ? 'tight'
        : shoulderEase < -0.3
          ? 'snug'
          : shoulderEase <= 1.8
            ? 'ideal'
            : shoulderEase <= 4.0
              ? 'relaxed'
              : 'loose';
    zones.push({
      zone: 'Shoulder',
      garmentCm: estGarmentShoulder,
      bodyCm: lock.shoulderWidth,
      easeCm: shoulderEase,
      status: shoulderStatus,
      note:
        Math.abs(shoulderEase) <= 0.6
          ? 'exact match'
          : shoulderStatus === 'tight'
            ? 'narrow seam'
            : shoulderStatus === 'loose'
              ? 'drop shoulder'
              : 'aligned seam',
    });

    // Bicep sleeve ease (ISO 8559 secondary indicator)
    const estGarmentSleeve =
      Math.round(
        ((isWomen ? 8.8 + row.chest_cm * 0.215 : 10.0 + row.chest_cm * 0.235) +
          (isWoven ? 7.2 : 6.0) +
          brandOffset.chestOffsetCm * 0.15) *
          10
      ) / 10;
    const bicepEase = Math.round((estGarmentSleeve - lock.bicep) * 10) / 10;
    const bicepStatus = classifyZoneStatus(bicepEase, ranges.bicep);
    zones.push({
      zone: 'Bicep',
      garmentCm: estGarmentSleeve,
      bodyCm: lock.bicep,
      easeCm: bicepEase,
      targetRangeCm: [ranges.bicep.min, ranges.bicep.max],
      status: bicepStatus,
      note:
        bicepStatus === 'tight'
          ? 'snug sleeve'
          : bicepStatus === 'ideal'
            ? 'clean sleeve room'
            : 'relaxed sleeve',
    });
  }

  return zones;
}

function scoreRowForEase(
  zones: ZoneEaseDetail[],
  ranges: ReturnType<typeof resolveTargetEaseRanges>,
  fabricSpec: EaseWindowSpec
): number {
  let totalPenalty = 0;

  for (const z of zones) {
    if (z.zone === 'Shoulder') {
      totalPenalty += Math.abs(z.easeCm) * 0.35;
      continue;
    }
    if (z.zone === 'Bicep') {
      const bDiff = z.easeCm - ranges.bicep.ideal;
      totalPenalty += Math.abs(bDiff) * (bDiff < 0 ? 0.55 : 0.25);
      continue;
    }

    const ideal =
      z.zone === 'Chest' || z.zone === 'Bust'
        ? ranges.chest.ideal
        : z.zone === 'Waist'
          ? ranges.waist.ideal
          : ranges.hip.ideal;

    const diff = z.easeCm - ideal;
    const tightMultiplier = diff < 0 ? 1.55 * fabricSpec.toleranceStrictness : 0.92;
    totalPenalty += Math.abs(diff) * tightMultiplier;
  }

  return totalPenalty;
}

function summarizeVerdict(zones: ZoneEaseDetail[]): {
  verdict: GarmentFitEvaluation['fitVerdict'];
  alertHeadline: string | null;
} {
  const coreZones = zones.filter((z) => z.zone !== 'Shoulder' && z.zone !== 'Bicep');
  if (coreZones.some((z) => z.status === 'tight')) {
    const tightNames = coreZones
      .filter((z) => z.status === 'tight')
      .map((z) => z.zone.toLowerCase())
      .join(' & ');
    return {
      verdict: 'tight',
      alertHeadline: `Small / Tight at ${tightNames}`,
    };
  }
  if (coreZones.some((z) => z.status === 'loose')) {
    return {
      verdict: 'loose',
      alertHeadline: 'Runs roomy / loose',
    };
  }
  if (coreZones.some((z) => z.status === 'relaxed')) {
    return { verdict: 'relaxed', alertHeadline: null };
  }
  return { verdict: 'ideal', alertHeadline: null };
}

function computeConfidenceScore(
  zones: ZoneEaseDetail[],
  sanityScore: number,
  verificationStatus: string,
  hasBetweenSizesNote: boolean,
  sampleCount: number,
  sizeShifted: boolean,
  fabricSpec: EaseWindowSpec,
  warningsCount: number
): number {
  let score = 94;

  if (zones.length === 0) score -= 24;
  if (sanityScore < 95) score -= Math.round((100 - sanityScore) * 0.4);
  if (hasBetweenSizesNote) score -= 6;
  if (verificationStatus !== 'verified_official') score -= 8;

  const coreZones = zones.filter((z) => z.zone !== 'Bicep');
  const tightZones = coreZones.filter((z) => z.status === 'tight').length;
  const looseZones = coreZones.filter((z) => z.status === 'loose').length;
  const tightPenaltyPerZone = Math.round(10 * fabricSpec.toleranceStrictness);
  const loosePenaltyPerZone = Math.round(6.5 * Math.max(0.85, fabricSpec.toleranceStrictness * 0.8));
  score -= tightZones * tightPenaltyPerZone + looseZones * loosePenaltyPerZone;
  score -= warningsCount * 4;
  if (sizeShifted) score -= 2;

  score += Math.min(7, Math.round(sampleCount * 1.5));

  return Math.max(38, Math.min(99, Math.round(score)));
}

/**
 * Standalone Aptum v2 Verdict Engine (`computeAptumVerdict`):
 * Evaluates ANY garment from a pasted store URL (Zara, H&M, Cotton On, Uniqlo) or partner
 * embed widget directly against an ISO 8559 `MeasurementLock`, using exact tailoring ease
 * formulas, brand offsets, dynamic seated/shrinkage checks, and silhouette scoring.
 */
export function computeAptumVerdict(
  lockOrProfile: MeasurementLock | FitProfile,
  spec: UniversalGarmentSpec,
  dynamicOffsets?: DynamicBrandOffsetState
): AptumFitVerdict {
  const validation = validateAnthropometricProportions(lockOrProfile);
  const lock = validation.clampedLock;
  const dept = lock.department === 'Women' ? 'Women' : 'Men';

  const inferredFabricClass: FabricStretchClass =
    spec.fabricType === 'athletic'
      ? 'athletic_stretch'
      : spec.fabricType === 'denim'
        ? (spec.fabricStretchPct ?? 0) >= 3
          ? 'stretch_woven'
          : 'denim_rigid'
        : spec.fabricType === 'knit_hoodie'
          ? 'heavy_fleece'
          : spec.fabricType === 'knit_tee'
            ? (spec.fabricStretchPct ?? 8) >= 20
              ? 'athletic_stretch'
              : 'knit_jersey'
            : spec.fabricType === 'woven'
              ? (spec.fabricStretchPct ?? 0) >= 3
                ? 'stretch_woven'
                : 'woven_non_stretch'
              : classifyFabricStretch(
                  spec.fabricText,
                  spec.category,
                  spec.title ?? '',
                  undefined,
                  spec.fabricStretchPct
                );

  const fabricSpec = FABRIC_EASE_WINDOWS[inferredFabricClass];
  const stretchPct = estimateFabricStretchPct(
    inferredFabricClass,
    spec.fabricText,
    spec.fabricStretchPct
  );
  const cottonShrink = isCottonShrinkageRisk(
    spec.fabricText,
    inferredFabricClass,
    spec.is100CottonNonPreShrunk
  );

  const ranges = resolveTargetEaseRanges({
    category: spec.category,
    fabricClass: inferredFabricClass,
    stretchPct,
    fitPref: lock.fitPreference,
    garmentCut: spec.garmentCut,
    layering: spec.layering,
    title: spec.title,
  });

  const brandOffset = getBrandOffset(spec.brand, spec.category, dept, dynamicOffsets);
  const isLower =
    spec.category === 'Trousers' ||
    spec.category === 'Shorts' ||
    spec.category === 'Skirts' ||
    spec.category === 'Bottoms';

  const ladder =
    spec.availableSizes && spec.availableSizes.length > 0
      ? spec.availableSizes
      : [...STANDARD_LADDER];

  // Construct ISO 8559 graded body-chart midpoints per size for the selected brand & dept
  const gradedRows: Array<{ label: string; score: number; zones: ZoneEaseDetail[] }> = ladder.map(
    (label, i) => {
      const stdIdx = STANDARD_LADDER.indexOf(label.toUpperCase() as (typeof STANDARD_LADDER)[number]);
      const idx = stdIdx >= 0 ? stdIdx : Math.min(STANDARD_LADDER.length - 1, Math.max(0, i));

      // Uniqlo SEA neutral body midpoints + brand Asian/Western offset
      const baseChest = (dept === 'Women' ? 76 + idx * 5.5 : 82 + idx * 6.0) + brandOffset.chestOffsetCm;
      const baseWaist = (dept === 'Women' ? 60 + idx * 5.2 : 70 + idx * 5.6) + brandOffset.waistOffsetCm;
      const baseHip = (dept === 'Women' ? 84 + idx * 5.4 : 86 + idx * 5.4) + brandOffset.hipsOffsetCm;

      const isWoven =
        inferredFabricClass === 'woven_non_stretch' ||
        inferredFabricClass === 'denim_rigid' ||
        inferredFabricClass === 'stretch_woven';
      const cutBoost =
        spec.garmentCut === 'oversized'
          ? 14
          : spec.garmentCut === 'relaxed' || spec.garmentCut === 'wide_leg'
            ? 6
            : spec.garmentCut === 'fitted'
              ? -3
              : 0;

      const patternChestEase =
        (isWoven
          ? 10.0
          : inferredFabricClass === 'heavy_fleece'
            ? 12.5
            : inferredFabricClass === 'athletic_stretch'
              ? 0.5
              : 4.5) + cutBoost;
      const patternWaistEase =
        (spec.garmentCut === 'wide_leg' ? 4.0 : isWoven ? 2.5 : 3.0) +
        (spec.garmentCut === 'fitted' ? -0.8 : 0);
      const patternHipEase =
        spec.garmentCut === 'wide_leg'
          ? 15.0
          : spec.garmentCut === 'fitted'
            ? 5.0
            : isWoven
              ? 9.0
              : 6.0;

      const zones: ZoneEaseDetail[] = [];

      if (!isLower) {
        const garmentChest = Math.round((baseChest + patternChestEase) * 10) / 10;
        const chestEase = Math.round((garmentChest - lock.chest) * 10) / 10;
        const cStatus = classifyZoneStatus(chestEase, ranges.chest);
        zones.push({
          zone: dept === 'Men' ? 'Chest' : 'Bust',
          garmentCm: garmentChest,
          bodyCm: lock.chest,
          easeCm: chestEase,
          targetRangeCm: [ranges.chest.min, ranges.chest.max],
          status: cStatus,
          note: cStatus === 'tight' ? 'Tight' : cStatus === 'ideal' ? 'Target ease' : cStatus === 'snug' ? 'Snug' : 'Relaxed',
        });

        const garmentShoulder =
          Math.round(
            ((dept === 'Women' ? 20.6 + baseChest * 0.214 : 22.8 + baseChest * 0.236) +
              brandOffset.shoulderOffsetCm * 0.45 +
              cutBoost * 0.16) *
              10
          ) / 10;
        const shoulderEase = Math.round((garmentShoulder - lock.shoulderWidth) * 10) / 10;
        zones.push({
          zone: 'Shoulder',
          garmentCm: garmentShoulder,
          bodyCm: lock.shoulderWidth,
          easeCm: shoulderEase,
          status:
            shoulderEase < -1.2 ? 'tight' : shoulderEase <= 2.2 ? 'ideal' : 'relaxed',
          note: Math.abs(shoulderEase) <= 0.6 ? 'Exact match' : shoulderEase > 0 ? 'Easy seam' : 'Narrow seam',
        });

        const garmentBicep =
          Math.round(
            ((dept === 'Women' ? 8.8 + baseChest * 0.215 : 10.0 + baseChest * 0.235) +
              (isWoven ? 7.5 : 6.0) +
              cutBoost * 0.22) *
              10
          ) / 10;
        const bicepEase = Math.round((garmentBicep - lock.bicep) * 10) / 10;
        const bStatus = classifyZoneStatus(bicepEase, ranges.bicep);
        zones.push({
          zone: 'Bicep',
          garmentCm: garmentBicep,
          bodyCm: lock.bicep,
          easeCm: bicepEase,
          targetRangeCm: [ranges.bicep.min, ranges.bicep.max],
          status: bStatus,
          note: bStatus === 'tight' ? 'Snug sleeve' : 'Clean sleeve room',
        });
      }

      if (isLower || spec.category === 'Dresses') {
        const garmentWaist = Math.round((baseWaist + patternWaistEase) * 10) / 10;
        const waistEase = Math.round((garmentWaist - lock.waist) * 10) / 10;
        const wStatus = classifyZoneStatus(waistEase, ranges.waist);
        zones.push({
          zone: 'Waist',
          garmentCm: garmentWaist,
          bodyCm: lock.waist,
          easeCm: waistEase,
          targetRangeCm: [ranges.waist.min, ranges.waist.max],
          status: wStatus,
          note: wStatus === 'tight' ? 'Tight' : wStatus === 'ideal' ? 'Target ease' : wStatus === 'snug' ? 'Snug' : 'Relaxed',
        });

        const garmentHip = Math.round((baseHip + patternHipEase) * 10) / 10;
        const hipEase = Math.round((garmentHip - lock.hip) * 10) / 10;
        const hStatus = classifyZoneStatus(hipEase, ranges.hip);
        zones.push({
          zone: 'Hips',
          garmentCm: garmentHip,
          bodyCm: lock.hip,
          easeCm: hipEase,
          targetRangeCm: [ranges.hip.min, ranges.hip.max],
          status: hStatus,
          note: hStatus === 'tight' ? 'Tight' : hStatus === 'ideal' ? 'Target ease' : hStatus === 'snug' ? 'Contoured' : 'Roomy seat',
        });
      }

      return {
        label,
        score: scoreRowForEase(zones, ranges, fabricSpec),
        zones,
      };
    }
  );

  const sorted = [...gradedRows].sort((a, b) => a.score - b.score);
  const winner = sorted[0];
  const runnerUp = sorted[1] && sorted[1].score - winner.score <= 6.5 ? sorted[1] : null;

  const warnings = [
    ...validation.friendlyPrompts,
    ...buildRealWorldWarnings({
      zones: winner.zones,
      category: spec.category,
      fabricClass: inferredFabricClass,
      stretchPct,
      cottonShrinkRisk: cottonShrink,
      chestRange: ranges.chest,
      waistRange: ranges.waist,
    }),
  ];

  const silhouette = evaluateGarmentSilhouette(lock, {
    title: spec.title,
    category: spec.category,
    fitLabel: spec.garmentCut,
  });

  const confidenceScore = computeConfidenceScore(
    winner.zones,
    validation.sanityScore,
    'verified_official',
    Boolean(runnerUp),
    brandOffset.sampleCount,
    false,
    fabricSpec,
    warnings.length
  );

  const crossBrand = translateSizeAcrossBrands(lock, isLower ? 'bottoms' : 'tops', dynamicOffsets);

  return {
    recommendedSize: winner.label,
    alternateSize: runnerUp?.label ?? null,
    confidenceScore,
    zoneDeltas: winner.zones,
    plainEnglishWhy: buildPlainEnglishWhy({
      recommendedSize: winner.label,
      category: spec.category,
      fitPref: lock.fitPreference,
      zones: winner.zones,
      warnings,
      fabricClass: inferredFabricClass,
      alternateSize: runnerUp?.label ?? null,
    }),
    warnings,
    silhouetteMatchScore: silhouette.silhouetteMatchScore,
    silhouetteInsight: silhouette.insight,
    crossBrandSummary: crossBrand.headline,
    fabricClass: inferredFabricClass,
    fabricLabel: fabricSpec.label,
    layering: spec.layering ?? 'none',
  };
}

/**
 * Evaluates a catalog garment using Aptum's ISO 8559 fabric-ease tolerance engine, dynamic user
 * fitPreference shifting, 14-cm anthropometry sanity validation, seated/shrinkage warnings,
 * silhouette scoring, and SEA/AU cross-brand normalizer.
 */
export function evaluateGarmentFit(
  product: Product,
  brandName: string,
  bodyOutcome: BodyComparisonOutcome | null,
  profile: FitProfile | null,
  dynamicOffsets?: DynamicBrandOffsetState,
  targetSizeOverride?: string
): GarmentFitEvaluation | null {
  if (!profile || !bodyOutcome || bodyOutcome.rows.length === 0) return null;

  const pref = normalizeFitPreference(profile.preference);
  const lockPref = toLockFitPreference(pref);
  const fabricClass = classifyFabricStretch(
    product.fabric,
    product.category,
    product.title,
    product.stretch_info
  );
  const fabricSpec = FABRIC_EASE_WINDOWS[fabricClass];
  const stretchPct = estimateFabricStretchPct(fabricClass, product.fabric);
  const cottonShrink = isCottonShrinkageRisk(product.fabric, fabricClass);
  const validation = validateAnthropometricProportions(profile);
  const lock = validation.clampedLock;

  const ranges = resolveTargetEaseRanges({
    category: product.category,
    fabricClass,
    stretchPct,
    fitPref: lockPref,
    title: `${product.title} ${product.fit_label}`,
  });

  const brandOffset = getBrandOffset(
    brandName,
    product.category,
    profile.department,
    dynamicOffsets
  );

  const scoredRows: Array<{ row: BodyComparisonRow; score: number; zones: ZoneEaseDetail[] }> = [];
  for (const row of bodyOutcome.rows) {
    const zones = buildRowZoneDeltas(
      row,
      product,
      lock,
      fabricSpec,
      ranges,
      brandOffset,
      bodyOutcome.primary_axes
    );
    if (zones.length === 0) continue;
    scoredRows.push({
      row,
      score: scoreRowForEase(zones, ranges, fabricSpec),
      zones,
    });
  }

  scoredRows.sort((a, b) => a.score - b.score);
  const bestEntry = scoredRows[0] ?? null;
  const secondEntry =
    scoredRows[1] && bestEntry && scoredRows[1].score - bestEntry.score <= 6.0
      ? scoredRows[1]
      : null;

  const chartRecSize = bodyOutcome.recommended_size ?? null;
  const engineRecSize = bestEntry?.row.size_label ?? chartRecSize;
  const sizeShiftedByEngine = Boolean(
    chartRecSize && engineRecSize && chartRecSize !== engineRecSize
  );

  const activeSizeLabel = targetSizeOverride ?? engineRecSize ?? chartRecSize;
  const activeRow =
    (activeSizeLabel
      ? bodyOutcome.rows.find(
          (r) => r.size_label.trim().toLowerCase() === activeSizeLabel.trim().toLowerCase()
        )
      : undefined) ?? bestEntry?.row;

  const activeZones = activeRow
    ? buildRowZoneDeltas(
        activeRow,
        product,
        lock,
        fabricSpec,
        ranges,
        brandOffset,
        bodyOutcome.primary_axes
      )
    : bestEntry?.zones ?? [];

  const warnings = buildRealWorldWarnings({
    zones: activeZones,
    category: product.category,
    fabricClass,
    stretchPct,
    cottonShrinkRisk: cottonShrink,
    chestRange: ranges.chest,
    waistRange: ranges.waist,
  });

  const silhouette = evaluateGarmentSilhouette(lock, {
    title: product.title,
    category: product.category,
    fitLabel: product.fit_label,
  });

  const { verdict, alertHeadline } = summarizeVerdict(activeZones);
  const confidenceScore = computeConfidenceScore(
    activeZones,
    validation.sanityScore,
    bodyOutcome.verification_status,
    Boolean(bodyOutcome.between_sizes_note),
    brandOffset.sampleCount,
    sizeShiftedByEngine,
    fabricSpec,
    warnings.length
  );

  const primaryZone = activeZones.find((z) => z.zone !== 'Shoulder' && z.zone !== 'Bicep') ?? activeZones[0];
  const compactEaseCue = primaryZone
    ? `${formatSignedCm(primaryZone.easeCm)} ${primaryZone.zone.toLowerCase()}`
    : '';

  const crossBrand = engineRecSize
    ? getCrossBrandSizeEquivalents(
        profile,
        brandName,
        engineRecSize,
        product.category,
        dynamicOffsets
      )
    : null;

  return {
    recommendedSize: engineRecSize,
    alternateSize: secondEntry?.row.size_label ?? null,
    evaluatedSize: activeSizeLabel ?? null,
    sizeShiftedByEngine,
    fabricClass,
    fabricSpec,
    fitPreference: pref,
    zoneDeltas: activeZones,
    zoneSummary: formatZoneSummary(activeZones),
    compactEaseCue,
    plainEnglishWhy: buildPlainEnglishWhy({
      recommendedSize: activeSizeLabel ?? engineRecSize ?? 'M',
      category: product.category,
      fitPref: lockPref,
      zones: activeZones,
      warnings,
      fabricClass,
      alternateSize: secondEntry?.row.size_label ?? null,
    }),
    warnings,
    silhouetteMatchScore: silhouette.silhouetteMatchScore,
    silhouetteInsight: silhouette.insight,
    fitVerdict: verdict,
    fitAlertHeadline: alertHeadline,
    confidenceScore,
    sanityScore: validation.sanityScore,
    sanityWarnings: validation.warnings,
    friendlySanityPrompts: validation.friendlyPrompts,
    crossBrand,
    feedbackSampleCount: brandOffset.sampleCount,
  };
}
