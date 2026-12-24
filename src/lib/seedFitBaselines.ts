import type { FitPreference, FitProfile, ShopperDepartment } from '../types/fitnote.ts';

/**
 * Aptum v2 Gold-Standard Measurement & Tailoring Baselines
 *
 * Grounded in:
 * - ISO 8559-1 / ISO 8559-2 primary & secondary garment sizing indicators (cm)
 * - Standard commercial tailoring wearing-ease tables (woven tops, knits, bottoms, layering)
 * - Public fit & anthropometry reference schemas (ModCloth/RTR, 14-cm Human Body Measurements, 3-D Anthropometry)
 */

export type LockFitPreference = 'slim' | 'regular' | 'relaxed' | 'oversized';

/**
 * ISO 8559-1/2 aligned MeasurementLock (all linear dimensions in cm, weight in kg).
 */
export interface MeasurementLock {
  height: number;
  chest: number;
  waist: number;
  hip: number;
  shoulderWidth: number;
  bicep: number;
  torsoLength: number;
  inseam: number;
  weight: number | null;
  fitPreference: LockFitPreference;
  department?: ShopperDepartment;
}

export interface ModClothRtrBaselineRecord {
  height_cm: number;
  weight_kg: number;
  bust_chest_cm: number;
  waist_cm: number;
  hips_cm: number;
  body_type: 'athletic' | 'straight_narrow' | 'hourglass' | 'pear' | 'full_bust' | 'petite' | 'broad';
  category: 'Tops' | 'Button-ups' | 'Bottoms' | 'Trousers' | 'Shorts' | 'Dresses' | 'Outerwear' | 'Skirts';
  standardized_size: 'XXS' | 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL';
  fit: 'small' | 'fit' | 'large';
}

export interface DimensionBoundCm {
  min: number;
  p5: number;
  p50: number;
  p95: number;
  max: number;
}

export interface Anthropometry14DimBounds {
  height: DimensionBoundCm;
  chest: DimensionBoundCm;
  waist: DimensionBoundCm;
  hip: DimensionBoundCm;
  arm_length: DimensionBoundCm;
  bicep: DimensionBoundCm;
  forearm: DimensionBoundCm;
  leg_length: DimensionBoundCm;
  calf: DimensionBoundCm;
  ankle: DimensionBoundCm;
  neck: DimensionBoundCm;
  shoulder: DimensionBoundCm;
  thigh: DimensionBoundCm;
  inseam: DimensionBoundCm;
}

export interface Body3dDimensionSpec {
  biacromial_breadth_cm: number | null;
  sleeve_inseam_cm: number | null;
  sleeve_outseam_cm: number | null;
  chest_circum_cm: number | null;
  waist_circum_preferred_cm: number | null;
  hip_circum_cm: number | null;
  neck_circum_base_cm: number | null;
  jean_inseam_cm: number | null;
  reported_pants_waist_in: number | null;
  reported_pants_inseam_in: number | null;
}

export interface AnthropometryValidationResult {
  isPlausible: boolean;
  sanityScore: number; // 0..100
  warnings: string[];
  friendlyPrompts: string[];
  clampedLock: MeasurementLock;
  estimated3d: Body3dDimensionSpec;
}

export type FabricStretchClass =
  | 'woven_non_stretch'
  | 'denim_rigid'
  | 'stretch_woven'
  | 'knit_jersey'
  | 'heavy_fleece'
  | 'athletic_stretch';

export type LayeringLevel = 'none' | 'base_layer' | 'mid_layer' | 'heavy_outerwear';

export interface EaseRangeCm {
  min: number;
  ideal: number;
  max: number;
}

/**
 * Exact ISO / Commercial Tailoring Wearing-Ease Tables (cm = finished_garment_cm - user_body_cm).
 */
export const TAILORING_EASE_TABLES = {
  wovenTops: {
    chest: {
      slim: { min: 5.0, ideal: 6.5, max: 8.0 },
      regular: { min: 8.0, ideal: 10.0, max: 12.0 },
      relaxed: { min: 15.0, ideal: 17.5, max: 20.0 },
      oversized: { min: 25.0, ideal: 28.0, max: 34.0 },
    } as Record<LockFitPreference, EaseRangeCm>,
    bicep: {
      slim: { min: 5.0, ideal: 5.5, max: 6.5 },
      regular: { min: 7.0, ideal: 7.5, max: 8.5 },
      relaxed: { min: 10.0, ideal: 11.5, max: 14.0 },
      oversized: { min: 12.0, ideal: 14.0, max: 18.0 },
    } as Record<LockFitPreference, EaseRangeCm>,
  },
  knitTees: {
    chestHighStretch: {
      slim: { min: -2.0, ideal: -0.5, max: 1.5 }, // Negative ease ONLY when fabricStretchPct >= 20%
      regular: { min: 3.0, ideal: 4.5, max: 6.0 },
      relaxed: { min: 8.0, ideal: 10.0, max: 12.0 },
      oversized: { min: 20.0, ideal: 24.0, max: 30.0 },
    } as Record<LockFitPreference, EaseRangeCm>,
    chestStandardStretch: {
      slim: { min: 0.5, ideal: 2.0, max: 4.0 },
      regular: { min: 3.0, ideal: 4.5, max: 6.0 },
      relaxed: { min: 8.0, ideal: 10.0, max: 12.0 },
      oversized: { min: 20.0, ideal: 24.0, max: 30.0 },
    } as Record<LockFitPreference, EaseRangeCm>,
  },
  knitHoodies: {
    chest: {
      slim: { min: 6.0, ideal: 8.0, max: 10.0 },
      regular: { min: 10.0, ideal: 12.5, max: 15.0 },
      relaxed: { min: 14.0, ideal: 17.0, max: 20.0 },
      oversized: { min: 20.0, ideal: 25.0, max: 30.0 },
    } as Record<LockFitPreference, EaseRangeCm>,
  },
  bottoms: {
    fitted: {
      waist: { min: 1.0, ideal: 1.8, max: 2.5 },
      hip: { min: 4.0, ideal: 5.0, max: 6.0 },
    },
    straight: {
      waist: { min: 2.0, ideal: 2.5, max: 3.0 },
      hip: { min: 8.0, ideal: 10.0, max: 12.0 },
    },
    wideLeg: {
      waist: { min: 2.5, ideal: 4.0, max: 7.0 }, // elastic/relaxed waist
      hip: { min: 12.0, ideal: 16.0, max: 20.0 },
    },
  },
  layeringCm: {
    none: { min: 0, ideal: 0, max: 0 },
    base_layer: { min: 3, ideal: 4, max: 5 },
    mid_layer: { min: 8, ideal: 10, max: 12 },
    heavy_outerwear: { min: 15, ideal: 20, max: 25 },
  } as Record<LayeringLevel, EaseRangeCm>,
} as const;

export interface EaseWindowSpec {
  id: FabricStretchClass;
  label: string;
  shortNote: string;
  minChestEaseCm: number;
  idealChestEaseCm: number;
  maxChestEaseCm: number;
  minWaistEaseCm: number;
  idealWaistEaseCm: number;
  maxWaistEaseCm: number;
  minHipEaseCm: number;
  idealHipEaseCm: number;
  maxHipEaseCm: number;
  toleranceStrictness: number;
  stretchPctRange: [number, number];
}

export interface BrandOffsetPrior {
  brandKey: string;
  displayName: string;
  sizingSystem: 'Asian' | 'EU' | 'AU' | 'US' | 'Global';
  regionGroup: 'SEA/Asian' | 'European' | 'AU/NZ' | 'US/Global';
  tops: {
    men: { chest_cm: number; waist_cm: number; shoulder_cm: number };
    women: { chest_cm: number; waist_cm: number; shoulder_cm: number };
  };
  bottoms: {
    men: { waist_cm: number; hips_cm: number };
    women: { waist_cm: number; hips_cm: number };
  };
  notes: string;
}

export const ANTHROPOMETRY_REFERENCE_SUMMARY = [
  {
    id: 'iso_8559',
    title: 'ISO 8559-1 / ISO 8559-2 Garment Sizing Indicators',
    source: 'ISO 8559-1:2017 & ISO 8559-2:2017',
    records_in_source: 14,
    usage: 'Primary & secondary anthropometric field definitions and standard wearing-ease tables',
  },
  {
    id: 'modcloth_rtr',
    title: 'ModCloth & Rent the Runway Fit Schema',
    source: 'rmisra/clothing-fit-dataset-for-size-recommendation (CC BY 4.0)',
    records_in_source: 275334,
    usage: 'Schema alignment for height/weight/bust/waist/hips/body_type -> small | fit | large priors',
  },
  {
    id: 'human_body_14',
    title: 'Human Body Measurements (14 cm dimensions)',
    source: 'krishujeniya/human-body-measurements',
    records_in_source: 2019,
    usage: 'Realistic cm bounds & cross-axis proportion sanity checks during camera scans',
  },
  {
    id: 'body_3d_anthro',
    title: '3-D Anthropometry Measurements',
    source: 'thedevastator/3-d-anthropometry-measurements-of-human-body-sur',
    records_in_source: 2635,
    usage: 'biacromial_breadth (shoulder), sleeve, neck_circum_base & jean_inseam estimation',
  },
] as const;

export const ANTHROPOMETRY_BOUNDS_BY_DEPT: Record<ShopperDepartment, Anthropometry14DimBounds> = {
  Men: {
    height: { min: 152, p5: 164, p50: 175, p95: 189, max: 205 },
    chest: { min: 76, p5: 85, p50: 97, p95: 114, max: 138 },
    waist: { min: 60, p5: 70, p50: 83, p95: 104, max: 132 },
    hip: { min: 78, p5: 86, p50: 97, p95: 113, max: 134 },
    arm_length: { min: 52, p5: 56, p50: 61, p95: 67, max: 74 },
    bicep: { min: 23, p5: 27, p50: 32, p95: 39, max: 46 },
    forearm: { min: 20, p5: 23, p50: 27, p95: 31, max: 36 },
    leg_length: { min: 72, p5: 77, p50: 83, p95: 91, max: 101 },
    calf: { min: 30, p5: 33, p50: 37, p95: 42, max: 48 },
    ankle: { min: 18, p5: 20, p50: 22.5, p95: 25.5, max: 29 },
    neck: { min: 33, p5: 35.5, p50: 38.5, p95: 43, max: 48 },
    shoulder: { min: 38, p5: 41.5, p50: 45.5, p95: 50.5, max: 56 },
    thigh: { min: 44, p5: 49, p50: 56, p95: 65, max: 76 },
    inseam: { min: 68, p5: 73, p50: 79, p95: 86, max: 94 },
  },
  Women: {
    height: { min: 142, p5: 152, p50: 162, p95: 175, max: 192 },
    chest: { min: 70, p5: 78, p50: 89, p95: 108, max: 132 },
    waist: { min: 54, p5: 61, p50: 72, p95: 94, max: 122 },
    hip: { min: 76, p5: 84, p50: 95, p95: 114, max: 138 },
    arm_length: { min: 47, p5: 51, p50: 56, p95: 61, max: 67 },
    bicep: { min: 20, p5: 23, p50: 27, p95: 34, max: 42 },
    forearm: { min: 18, p5: 20, p50: 23.5, p95: 27.5, max: 32 },
    leg_length: { min: 66, p5: 71, p50: 77, p95: 84, max: 93 },
    calf: { min: 28, p5: 30.5, p50: 34.5, p95: 40, max: 46 },
    ankle: { min: 17, p5: 18.5, p50: 20.5, p95: 23.5, max: 27 },
    neck: { min: 29, p5: 31, p50: 33.5, p95: 37.5, max: 42 },
    shoulder: { min: 34, p5: 36.5, p50: 39.5, p95: 43.5, max: 49 },
    thigh: { min: 43, p5: 48, p50: 55, p95: 65, max: 76 },
    inseam: { min: 62, p5: 68, p50: 74, p95: 81, max: 89 },
  },
  Unisex: {
    height: { min: 142, p5: 155, p50: 169, p95: 186, max: 205 },
    chest: { min: 70, p5: 80, p50: 93, p95: 112, max: 138 },
    waist: { min: 54, p5: 64, p50: 78, p95: 101, max: 132 },
    hip: { min: 76, p5: 85, p50: 96, p95: 114, max: 138 },
    arm_length: { min: 47, p5: 52, p50: 58.5, p95: 66, max: 74 },
    bicep: { min: 20, p5: 24, p50: 29.5, p95: 38, max: 46 },
    forearm: { min: 18, p5: 21, p50: 25, p95: 30, max: 36 },
    leg_length: { min: 66, p5: 73, p50: 80, p95: 89, max: 101 },
    calf: { min: 28, p5: 31, p50: 35.5, p95: 41, max: 48 },
    ankle: { min: 17, p5: 19, p50: 21.5, p95: 25, max: 29 },
    neck: { min: 29, p5: 32, p50: 36, p95: 42, max: 48 },
    shoulder: { min: 34, p5: 38, p50: 42.5, p95: 49.5, max: 56 },
    thigh: { min: 43, p5: 48.5, p50: 55.5, p95: 65, max: 76 },
    inseam: { min: 62, p5: 69, p50: 76.5, p95: 85, max: 94 },
  },
};

export const FABRIC_EASE_WINDOWS: Record<FabricStretchClass, EaseWindowSpec> = {
  woven_non_stretch: {
    id: 'woven_non_stretch',
    label: 'Structured woven (non-stretch)',
    shortNote: 'ISO woven ease (+5–12 cm chest) — no negative ease allowed',
    minChestEaseCm: 5.0,
    idealChestEaseCm: 10.0,
    maxChestEaseCm: 20.0,
    minWaistEaseCm: 1.5,
    idealWaistEaseCm: 2.5,
    maxWaistEaseCm: 6.0,
    minHipEaseCm: 4.0,
    idealHipEaseCm: 9.0,
    maxHipEaseCm: 14.0,
    toleranceStrictness: 1.38,
    stretchPctRange: [0, 1],
  },
  denim_rigid: {
    id: 'denim_rigid',
    label: 'Rigid denim (non-stretch)',
    shortNote: 'Strict seated waist & hip ease check',
    minChestEaseCm: 5.0,
    idealChestEaseCm: 9.0,
    maxChestEaseCm: 16.0,
    minWaistEaseCm: 2.0,
    idealWaistEaseCm: 2.5,
    maxWaistEaseCm: 5.0,
    minHipEaseCm: 4.5,
    idealHipEaseCm: 8.5,
    maxHipEaseCm: 14.0,
    toleranceStrictness: 1.42,
    stretchPctRange: [0, 1.5],
  },
  stretch_woven: {
    id: 'stretch_woven',
    label: 'Stretch woven / twill',
    shortNote: 'Balanced give across seams (2–6% stretch)',
    minChestEaseCm: 4.0,
    idealChestEaseCm: 8.5,
    maxChestEaseCm: 16.0,
    minWaistEaseCm: 1.0,
    idealWaistEaseCm: 2.5,
    maxWaistEaseCm: 6.5,
    minHipEaseCm: 3.0,
    idealHipEaseCm: 8.0,
    maxHipEaseCm: 14.0,
    toleranceStrictness: 1.05,
    stretchPctRange: [2, 6],
  },
  knit_jersey: {
    id: 'knit_jersey',
    label: 'Stretch knit / jersey',
    shortNote: 'Regular tee +3–6 cm · relaxed +8–12 cm',
    minChestEaseCm: 1.0,
    idealChestEaseCm: 4.5,
    maxChestEaseCm: 12.0,
    minWaistEaseCm: 0.0,
    idealWaistEaseCm: 3.5,
    maxWaistEaseCm: 10.0,
    minHipEaseCm: 0.5,
    idealHipEaseCm: 4.5,
    maxHipEaseCm: 12.0,
    toleranceStrictness: 0.78,
    stretchPctRange: [6, 16],
  },
  heavy_fleece: {
    id: 'heavy_fleece',
    label: 'Heavyweight fleece / hoodie',
    shortNote: 'Regular hoodie +10–15 cm · oversized +20–30 cm',
    minChestEaseCm: 8.0,
    idealChestEaseCm: 12.5,
    maxChestEaseCm: 26.0,
    minWaistEaseCm: 4.0,
    idealWaistEaseCm: 9.0,
    maxWaistEaseCm: 18.0,
    minHipEaseCm: 4.0,
    idealHipEaseCm: 9.0,
    maxHipEaseCm: 18.0,
    toleranceStrictness: 0.84,
    stretchPctRange: [4, 10],
  },
  athletic_stretch: {
    id: 'athletic_stretch',
    label: 'High-stretch performance (20%+ elastane)',
    shortNote: 'Negative ease (−2 to 0 cm) safe for fitted cuts',
    minChestEaseCm: -2.0,
    idealChestEaseCm: 1.5,
    maxChestEaseCm: 9.0,
    minWaistEaseCm: -2.0,
    idealWaistEaseCm: 1.0,
    maxWaistEaseCm: 7.0,
    minHipEaseCm: -2.0,
    idealHipEaseCm: 1.5,
    maxHipEaseCm: 8.0,
    toleranceStrictness: 0.62,
    stretchPctRange: [20, 40],
  },
};

export const STARTER_BRAND_OFFSET_WEIGHTS: BrandOffsetPrior[] = [
  {
    brandKey: 'uniqlo',
    displayName: 'Uniqlo',
    sizingSystem: 'Asian',
    regionGroup: 'SEA/Asian',
    tops: {
      men: { chest_cm: 0.0, waist_cm: 0.0, shoulder_cm: 0.0 },
      women: { chest_cm: 0.0, waist_cm: 0.0, shoulder_cm: 0.0 },
    },
    bottoms: {
      men: { waist_cm: 0.0, hips_cm: 0.0 },
      women: { waist_cm: 0.0, hips_cm: 0.0 },
    },
    notes: 'SEA / JP neutral reference anchor.',
  },
  {
    brandKey: 'zara',
    displayName: 'Zara',
    sizingSystem: 'EU',
    regionGroup: 'European',
    tops: {
      men: { chest_cm: -3.0, waist_cm: -2.5, shoulder_cm: -1.0 },
      women: { chest_cm: -2.5, waist_cm: -2.0, shoulder_cm: -0.8 },
    },
    bottoms: {
      men: { waist_cm: -2.0, hips_cm: -1.5 },
      women: { waist_cm: -2.0, hips_cm: -1.5 },
    },
    notes: 'Tailored European block; typically runs ~1 size slimmer in chest & waist than Uniqlo SEA.',
  },
  {
    brandKey: 'h&m',
    displayName: 'H&M',
    sizingSystem: 'EU',
    regionGroup: 'European',
    tops: {
      men: { chest_cm: 1.5, waist_cm: 1.5, shoulder_cm: 0.6 },
      women: { chest_cm: 1.8, waist_cm: 1.5, shoulder_cm: 0.5 },
    },
    bottoms: {
      men: { waist_cm: 1.5, hips_cm: 1.2 },
      women: { waist_cm: 1.5, hips_cm: 1.8 },
    },
    notes: 'Relaxed EU block; slightly roomier than Uniqlo Asian sizing at the same tag.',
  },
  {
    brandKey: 'cotton on',
    displayName: 'Cotton On',
    sizingSystem: 'AU',
    regionGroup: 'AU/NZ',
    tops: {
      men: { chest_cm: 2.5, waist_cm: 2.0, shoulder_cm: 1.0 },
      women: { chest_cm: 2.0, waist_cm: 1.8, shoulder_cm: 0.6 },
    },
    bottoms: {
      men: { waist_cm: 2.2, hips_cm: 2.0 },
      women: { waist_cm: 2.0, hips_cm: 2.2 },
    },
    notes: 'Australian relaxed block; runs roomier than Asian/Uniqlo & Zara cuts.',
  },
  {
    brandKey: 'cotton on body',
    displayName: 'Cotton On Body',
    sizingSystem: 'AU',
    regionGroup: 'AU/NZ',
    tops: {
      men: { chest_cm: 1.0, waist_cm: 1.0, shoulder_cm: 0.4 },
      women: { chest_cm: 1.2, waist_cm: 1.0, shoulder_cm: 0.3 },
    },
    bottoms: {
      men: { waist_cm: 1.0, hips_cm: 1.0 },
      women: { waist_cm: 0.8, hips_cm: 1.5 },
    },
    notes: 'AU active/lounge block; truer to snug AU sizing.',
  },
  {
    brandKey: 'muji',
    displayName: 'MUJI',
    sizingSystem: 'Asian',
    regionGroup: 'SEA/Asian',
    tops: {
      men: { chest_cm: -0.5, waist_cm: 0.0, shoulder_cm: -0.2 },
      women: { chest_cm: -0.5, waist_cm: -0.5, shoulder_cm: -0.2 },
    },
    bottoms: {
      men: { waist_cm: -0.5, hips_cm: 0.0 },
      women: { waist_cm: -0.5, hips_cm: -0.5 },
    },
    notes: 'Japanese straight block closely aligned with Uniqlo SEA.',
  },
  {
    brandKey: 'giordano',
    displayName: 'Giordano',
    sizingSystem: 'Asian',
    regionGroup: 'SEA/Asian',
    tops: {
      men: { chest_cm: -1.0, waist_cm: -0.5, shoulder_cm: -0.4 },
      women: { chest_cm: -1.0, waist_cm: -0.8, shoulder_cm: -0.3 },
    },
    bottoms: {
      men: { waist_cm: -0.8, hips_cm: -0.5 },
      women: { waist_cm: -0.8, hips_cm: -0.5 },
    },
    notes: 'SEA/HK sizing runs marginally trimmer than Uniqlo.',
  },
  {
    brandKey: 'love, bonito',
    displayName: 'Love, Bonito',
    sizingSystem: 'Asian',
    regionGroup: 'SEA/Asian',
    tops: {
      men: { chest_cm: -1.5, waist_cm: -1.5, shoulder_cm: -0.5 },
      women: { chest_cm: -2.0, waist_cm: -2.2, shoulder_cm: -0.6 },
    },
    bottoms: {
      men: { waist_cm: -1.5, hips_cm: -1.5 },
      women: { waist_cm: -2.0, hips_cm: -1.5 },
    },
    notes: 'Designed specifically for SEA petite-to-average waist/torso proportions.',
  },
  {
    brandKey: 'cos',
    displayName: 'COS',
    sizingSystem: 'EU',
    regionGroup: 'European',
    tops: {
      men: { chest_cm: 3.0, waist_cm: 2.5, shoulder_cm: 1.2 },
      women: { chest_cm: 2.8, waist_cm: 2.2, shoulder_cm: 1.0 },
    },
    bottoms: {
      men: { waist_cm: 1.8, hips_cm: 2.2 },
      women: { waist_cm: 1.5, hips_cm: 2.0 },
    },
    notes: 'Architectural European block with generous volume.',
  },
  {
    brandKey: 'mango',
    displayName: 'Mango',
    sizingSystem: 'EU',
    regionGroup: 'European',
    tops: {
      men: { chest_cm: -1.5, waist_cm: -1.5, shoulder_cm: -0.5 },
      women: { chest_cm: -1.2, waist_cm: -1.5, shoulder_cm: -0.4 },
    },
    bottoms: {
      men: { waist_cm: -1.0, hips_cm: -1.0 },
      women: { waist_cm: -1.2, hips_cm: -0.8 },
    },
    notes: 'Spanish EU block; slightly slimmer through shoulders and torso.',
  },
  {
    brandKey: 'pull&bear',
    displayName: 'Pull&Bear',
    sizingSystem: 'EU',
    regionGroup: 'European',
    tops: {
      men: { chest_cm: -1.0, waist_cm: -1.0, shoulder_cm: -0.3 },
      women: { chest_cm: -1.8, waist_cm: -1.5, shoulder_cm: -0.5 },
    },
    bottoms: {
      men: { waist_cm: -1.0, hips_cm: -0.8 },
      women: { waist_cm: -1.5, hips_cm: -1.2 },
    },
    notes: 'Youthful EU block; closer to Zara on fitted tops.',
  },
  {
    brandKey: "levi's",
    displayName: "Levi's",
    sizingSystem: 'US',
    regionGroup: 'US/Global',
    tops: {
      men: { chest_cm: 2.0, waist_cm: 1.8, shoulder_cm: 0.8 },
      women: { chest_cm: 1.5, waist_cm: 1.5, shoulder_cm: 0.5 },
    },
    bottoms: {
      men: { waist_cm: 1.5, hips_cm: 1.5 },
      women: { waist_cm: 1.0, hips_cm: 1.5 },
    },
    notes: 'US denim sizing benchmark with slight vanity ease vs tag inches.',
  },
  {
    brandKey: 'everlane',
    displayName: 'Everlane',
    sizingSystem: 'US',
    regionGroup: 'US/Global',
    tops: {
      men: { chest_cm: 2.2, waist_cm: 2.0, shoulder_cm: 0.8 },
      women: { chest_cm: 1.8, waist_cm: 1.5, shoulder_cm: 0.6 },
    },
    bottoms: {
      men: { waist_cm: 1.8, hips_cm: 1.8 },
      women: { waist_cm: 1.5, hips_cm: 2.0 },
    },
    notes: 'Modern US block; generally roomier than SEA brands.',
  },
  {
    brandKey: 'nike',
    displayName: 'Nike',
    sizingSystem: 'US',
    regionGroup: 'US/Global',
    tops: {
      men: { chest_cm: 1.5, waist_cm: 1.2, shoulder_cm: 0.6 },
      women: { chest_cm: 0.8, waist_cm: 0.5, shoulder_cm: 0.3 },
    },
    bottoms: {
      men: { waist_cm: 1.0, hips_cm: 1.0 },
      women: { waist_cm: 0.5, hips_cm: 1.0 },
    },
    notes: 'Global athletic block (Asian-fit sub-lines run closer to 0 cm).',
  },
  {
    brandKey: 'adidas',
    displayName: 'Adidas',
    sizingSystem: 'EU',
    regionGroup: 'European',
    tops: {
      men: { chest_cm: 1.8, waist_cm: 1.5, shoulder_cm: 0.6 },
      women: { chest_cm: 1.0, waist_cm: 0.8, shoulder_cm: 0.3 },
    },
    bottoms: {
      men: { waist_cm: 1.2, hips_cm: 1.2 },
      women: { waist_cm: 0.8, hips_cm: 1.0 },
    },
    notes: 'International EU/US sportswear block.',
  },
  {
    brandKey: 'lululemon',
    displayName: 'lululemon',
    sizingSystem: 'US',
    regionGroup: 'US/Global',
    tops: {
      men: { chest_cm: 0.5, waist_cm: 0.0, shoulder_cm: 0.3 },
      women: { chest_cm: -0.5, waist_cm: -1.0, shoulder_cm: 0.0 },
    },
    bottoms: {
      men: { waist_cm: 0.0, hips_cm: 0.0 },
      women: { waist_cm: -0.8, hips_cm: 0.0 },
    },
    notes: 'Contoured performance fit; Asia-Fit bottoms trim waist/length slightly.',
  },
];

export const STARTER_MODCLOTH_RTR_PRIORS: ModClothRtrBaselineRecord[] = [
  { height_cm: 158, weight_kg: 50, bust_chest_cm: 82, waist_cm: 64, hips_cm: 89, body_type: 'petite', category: 'Tops', standardized_size: 'XS', fit: 'fit' },
  { height_cm: 163, weight_kg: 56, bust_chest_cm: 87, waist_cm: 69, hips_cm: 94, body_type: 'hourglass', category: 'Dresses', standardized_size: 'S', fit: 'fit' },
  { height_cm: 165, weight_kg: 62, bust_chest_cm: 91, waist_cm: 75, hips_cm: 101, body_type: 'pear', category: 'Trousers', standardized_size: 'M', fit: 'small' },
  { height_cm: 168, weight_kg: 66, bust_chest_cm: 96, waist_cm: 78, hips_cm: 100, body_type: 'full_bust', category: 'Button-ups', standardized_size: 'M', fit: 'small' },
  { height_cm: 170, weight_kg: 72, bust_chest_cm: 99, waist_cm: 82, hips_cm: 105, body_type: 'hourglass', category: 'Dresses', standardized_size: 'L', fit: 'fit' },
  { height_cm: 173, weight_kg: 68, bust_chest_cm: 92, waist_cm: 76, hips_cm: 93, body_type: 'straight_narrow', category: 'Tops', standardized_size: 'M', fit: 'fit' },
  { height_cm: 176, weight_kg: 71, bust_chest_cm: 96, waist_cm: 80, hips_cm: 95, body_type: 'athletic', category: 'Button-ups', standardized_size: 'M', fit: 'fit' },
  { height_cm: 181, weight_kg: 69, bust_chest_cm: 89, waist_cm: 75, hips_cm: 87, body_type: 'straight_narrow', category: 'Tops', standardized_size: 'S', fit: 'large' },
  { height_cm: 180, weight_kg: 82, bust_chest_cm: 104, waist_cm: 87, hips_cm: 101, body_type: 'broad', category: 'Outerwear', standardized_size: 'L', fit: 'small' },
  { height_cm: 184, weight_kg: 88, bust_chest_cm: 108, waist_cm: 91, hips_cm: 104, body_type: 'broad', category: 'Tops', standardized_size: 'XL', fit: 'fit' },
  { height_cm: 172, weight_kg: 64, bust_chest_cm: 90, waist_cm: 76, hips_cm: 92, body_type: 'athletic', category: 'Shorts', standardized_size: 'M', fit: 'fit' },
  { height_cm: 162, weight_kg: 59, bust_chest_cm: 89, waist_cm: 72, hips_cm: 99, body_type: 'pear', category: 'Skirts', standardized_size: 'M', fit: 'fit' },
];

const round1 = (n: number): number => Math.round(n * 10) / 10;
const clampVal = (v: number, min: number, max: number): number =>
  round1(Math.max(min, Math.min(max, v)));

export function toLockFitPreference(pref: FitPreference | LockFitPreference | undefined): LockFitPreference {
  if (pref === 'fitted' || pref === 'slim') return 'slim';
  if (pref === 'relaxed') return 'relaxed';
  if (pref === 'oversized') return 'oversized';
  return 'regular';
}

export function fromLockFitPreference(pref: LockFitPreference): FitPreference {
  return pref === 'slim' ? 'fitted' : pref;
}

/**
 * Converts a FitProfile into an ISO 8559-1/2 MeasurementLock, filling any unmeasured
 * secondary indicators (shoulderWidth, bicep, torsoLength, inseam) from realistic
 * anthropometric proportions.
 */
export function fitProfileToMeasurementLock(profile: FitProfile): MeasurementLock {
  const isWomen = profile.department === 'Women';
  const dept: ShopperDepartment =
    profile.department === 'Men' || profile.department === 'Women' ? profile.department : 'Unisex';
  const bounds = ANTHROPOMETRY_BOUNDS_BY_DEPT[dept];

  const height = profile.height_cm ?? bounds.height.p50;
  const chest = profile.chest_cm ?? bounds.chest.p50;
  const waist = profile.waist_cm ?? bounds.waist.p50;
  const hip = profile.hips_cm ?? bounds.hip.p50;
  const inseam = profile.inseam_cm ?? round1(height * (isWomen ? 0.452 : 0.450));

  const shoulderFactor =
    profile.frame_somatotype === 'broad_muscular'
      ? 1.045
      : profile.frame_somatotype === 'lean_slim'
        ? 0.96
        : profile.frame_somatotype === 'athletic_taper'
          ? 1.025
          : 1.0;

  const shoulderWidth =
    profile.shoulder_width_cm ??
    round1(
      Math.min(
        56,
        Math.max(34, (isWomen ? 20.5 + chest * 0.215 : 22.8 + chest * 0.235) * shoulderFactor)
      )
    );

  const bicep =
    profile.bicep_cm ??
    round1(Math.min(46, Math.max(20, (isWomen ? 8.5 + chest * 0.21 : 9.8 + chest * 0.23))));

  // ISO 8559 torso length (C7 neck base to natural waist/crotch seat plane ~ 29–33% of height minus leg ratio)
  const torsoLength =
    profile.torso_length_cm ??
    round1(Math.max(38, Math.min(62, height * 0.305 - (inseam - height * 0.45) * 0.35)));

  return {
    height: round1(height),
    chest: round1(chest),
    waist: round1(waist),
    hip: round1(hip),
    shoulderWidth: round1(shoulderWidth),
    bicep: round1(bicep),
    torsoLength: round1(torsoLength),
    inseam: round1(inseam),
    weight: profile.weight_kg ?? null,
    fitPreference: toLockFitPreference(profile.preference),
    department: dept,
  };
}

export function measurementLockToFitProfile(
  lock: MeasurementLock,
  meta?: {
    profile_id?: string;
    name?: string;
    detected_build?: string;
    frame_somatotype?: FitProfile['frame_somatotype'];
    style_advice?: FitProfile['style_advice'];
    fit_feedback?: FitProfile['fit_feedback'];
  }
): FitProfile {
  return {
    profile_id: meta?.profile_id ?? `lock_${Date.now().toString(36)}`,
    name: meta?.name?.trim() || 'My Fit',
    department: lock.department ?? 'Unisex',
    chest_cm: round1(lock.chest),
    waist_cm: round1(lock.waist),
    hips_cm: round1(lock.hip),
    inseam_cm: round1(lock.inseam),
    height_cm: round1(lock.height),
    shoulder_width_cm: round1(lock.shoulderWidth),
    bicep_cm: round1(lock.bicep),
    torso_length_cm: round1(lock.torsoLength),
    weight_kg: lock.weight,
    preference: fromLockFitPreference(lock.fitPreference),
    detected_build: meta?.detected_build,
    frame_somatotype: meta?.frame_somatotype,
    style_advice: meta?.style_advice,
    fit_feedback: meta?.fit_feedback,
    updated_at: new Date().toISOString(),
    local_only_consent: true,
  };
}

export function deriveEstimated3dAnthropometry(profile: FitProfile): Body3dDimensionSpec {
  const lock = fitProfileToMeasurementLock(profile);
  const isWomen = lock.department === 'Women';
  const sleeveOutseam = round1(lock.height * (isWomen ? 0.342 : 0.349));
  const sleeveInseam = round1(sleeveOutseam * 0.78);
  const neckBase =
    profile.chest_cm !== null
      ? round1(Math.min(48, Math.max(29, (isWomen ? 19.2 + lock.chest * 0.16 : 21.8 + lock.chest * 0.172))))
      : null;

  return {
    biacromial_breadth_cm: lock.shoulderWidth,
    sleeve_inseam_cm: sleeveInseam,
    sleeve_outseam_cm: sleeveOutseam,
    chest_circum_cm: profile.chest_cm,
    waist_circum_preferred_cm: profile.waist_cm,
    hip_circum_cm: profile.hips_cm,
    neck_circum_base_cm: neckBase,
    jean_inseam_cm: lock.inseam,
    reported_pants_waist_in: profile.waist_cm !== null ? Math.round(profile.waist_cm / 2.54) : null,
    reported_pants_inseam_in: Math.round(lock.inseam / 2.54),
  };
}

/**
 * Validates a FitProfile or MeasurementLock against ISO 8559 & 14-cm anthropometric bounds.
 * Flags impossible camera scan outliers with friendly prompts ("Let's double-check your chest
 * measurement") and provides smoothly clamped values so sizing math stays stable.
 */
export function validateAnthropometricProportions(
  profileOrLock: FitProfile | MeasurementLock | null
): AnthropometryValidationResult {
  if (!profileOrLock) {
    const emptyLock: MeasurementLock = {
      height: 170,
      chest: 92,
      waist: 78,
      hip: 95,
      shoulderWidth: 43,
      bicep: 30,
      torsoLength: 51,
      inseam: 76,
      weight: null,
      fitPreference: 'regular',
      department: 'Unisex',
    };
    return {
      isPlausible: true,
      sanityScore: 0,
      warnings: [],
      friendlyPrompts: [],
      clampedLock: emptyLock,
      estimated3d: {
        biacromial_breadth_cm: null,
        sleeve_inseam_cm: null,
        sleeve_outseam_cm: null,
        chest_circum_cm: null,
        waist_circum_preferred_cm: null,
        hip_circum_cm: null,
        neck_circum_base_cm: null,
        jean_inseam_cm: null,
        reported_pants_waist_in: null,
        reported_pants_inseam_in: null,
      },
    };
  }

  const isProfile = 'profile_id' in profileOrLock;
  const rawLock: MeasurementLock = isProfile
    ? fitProfileToMeasurementLock(profileOrLock)
    : profileOrLock;

  const dept: ShopperDepartment =
    rawLock.department === 'Men' || rawLock.department === 'Women' ? rawLock.department : 'Unisex';
  const bounds = ANTHROPOMETRY_BOUNDS_BY_DEPT[dept];
  const warnings: string[] = [];
  const friendlyPrompts: string[] = [];
  let penalty = 0;

  const checkDim = (
    label: string,
    friendlyField: string,
    val: number | null | undefined,
    b: DimensionBoundCm
  ) => {
    if (val === null || val === undefined) return;
    if (val < b.min || val > b.max) {
      warnings.push(`${label} (${val} cm) is outside typical adult bounds (${b.min}–${b.max} cm).`);
      friendlyPrompts.push(`Let's double-check your ${friendlyField} measurement.`);
      penalty += 22;
    } else if (val < b.p5 || val > b.p95) {
      penalty += 4;
    }
  };

  checkDim('Height', 'height', isProfile ? profileOrLock.height_cm : rawLock.height, bounds.height);
  checkDim('Chest / bust', 'chest', isProfile ? profileOrLock.chest_cm : rawLock.chest, bounds.chest);
  checkDim('Waist', 'waist', isProfile ? profileOrLock.waist_cm : rawLock.waist, bounds.waist);
  checkDim('Hips', 'hip', isProfile ? profileOrLock.hips_cm : rawLock.hip, bounds.hip);
  checkDim('Inseam', 'inseam', isProfile ? profileOrLock.inseam_cm : rawLock.inseam, bounds.inseam);
  checkDim(
    'Shoulder width',
    'shoulder width',
    isProfile ? profileOrLock.shoulder_width_cm : rawLock.shoulderWidth,
    bounds.shoulder
  );
  checkDim('Bicep', 'bicep', isProfile ? profileOrLock.bicep_cm : rawLock.bicep, bounds.bicep);

  const chestVal = isProfile ? profileOrLock.chest_cm : rawLock.chest;
  const waistVal = isProfile ? profileOrLock.waist_cm : rawLock.waist;
  const hipsVal = isProfile ? profileOrLock.hips_cm : rawLock.hip;
  const heightVal = isProfile ? profileOrLock.height_cm : rawLock.height;
  const inseamVal = isProfile ? profileOrLock.inseam_cm : rawLock.inseam;

  if (chestVal && waistVal) {
    const waistToChest = waistVal / chestVal;
    if (waistToChest < 0.62 || waistToChest > 1.18) {
      warnings.push(
        `Waist-to-chest ratio (${waistToChest.toFixed(2)}) looks unusual — consider rechecking tape or photo scan.`
      );
      if (!friendlyPrompts.some((p) => p.includes('chest'))) {
        friendlyPrompts.push("Let's double-check your chest measurement.");
      }
      penalty += 18;
    }
  }

  if (hipsVal && waistVal) {
    const hipToWaist = hipsVal / waistVal;
    if (hipToWaist < 0.88 || hipToWaist > 1.62) {
      warnings.push(
        `Hip-to-waist ratio (${hipToWaist.toFixed(2)}) is outside common human proportion bounds.`
      );
      if (!friendlyPrompts.some((p) => p.includes('hip'))) {
        friendlyPrompts.push("Let's double-check your waist and hip measurements.");
      }
      penalty += 15;
    }
  }

  if (heightVal && inseamVal) {
    const inseamToHeight = inseamVal / heightVal;
    if (inseamToHeight < 0.36 || inseamToHeight > 0.54) {
      warnings.push(
        `Inseam-to-height ratio (${(inseamToHeight * 100).toFixed(0)}%) looks skewed relative to height.`
      );
      if (!friendlyPrompts.some((p) => p.includes('inseam'))) {
        friendlyPrompts.push("Let's double-check your inseam measurement.");
      }
      penalty += 12;
    }
  }

  const clampedLock: MeasurementLock = {
    ...rawLock,
    height: clampVal(rawLock.height, bounds.height.min, bounds.height.max),
    chest: clampVal(rawLock.chest, bounds.chest.min, bounds.chest.max),
    waist: clampVal(rawLock.waist, bounds.waist.min, bounds.waist.max),
    hip: clampVal(rawLock.hip, bounds.hip.min, bounds.hip.max),
    shoulderWidth: clampVal(rawLock.shoulderWidth, bounds.shoulder.min, bounds.shoulder.max),
    bicep: clampVal(rawLock.bicep, bounds.bicep.min, bounds.bicep.max),
    torsoLength: clampVal(rawLock.torsoLength, 38, 62),
    inseam: clampVal(rawLock.inseam, bounds.inseam.min, bounds.inseam.max),
  };

  const sanityScore = Math.max(0, Math.min(100, 100 - penalty));
  const syntheticProfile = isProfile ? profileOrLock : measurementLockToFitProfile(rawLock);

  return {
    isPlausible: warnings.length === 0,
    sanityScore,
    warnings,
    friendlyPrompts,
    clampedLock,
    estimated3d: deriveEstimated3dAnthropometry(syntheticProfile),
  };
}
