export type ClothingBulkClass =
  | 'compression_or_athletic'
  | 'fitted_everyday'
  | 'regular_drape'
  | 'loose_or_oversized'
  | 'heavy_outerwear';

export interface BrandAnchorSpec {
  chest?: number;
  waist?: number;
  hips?: number;
  label: string;
}

export type BrandAnchorGarmentType = 'top' | 'bottom' | 'dress';
export type BrandAnchorCut = 'slim' | 'regular' | 'relaxed_oversized';

export interface KnownBrandInput {
  brand?: unknown;
  size?: unknown;
  fitFeel?: unknown;
  garmentType?: unknown;
  garmentCut?: unknown;
}

export interface FitFeedbackInput {
  brand_name?: unknown;
  category?: unknown;
  size_label?: unknown;
  outcome?: unknown;
}

export type FrameSomatotype =
  | 'lean_slim'
  | 'athletic_taper'
  | 'balanced_average'
  | 'broad_muscular'
  | 'curvy_full';

export type CameraDistanceClass =
  | 'close_wide_angle'
  | 'standard_standing'
  | 'mirror_selfie';

export interface RawVisionEstimate {
  photo_usable?: boolean;
  detected_department?: 'Women' | 'Men' | 'Unisex';
  frame_somatotype?: FrameSomatotype;
  camera_distance_class?: CameraDistanceClass;
  estimated_height_cm?: number;
  estimated_frontal_widths_cm?: {
    chest_width_cm?: number;
    waist_width_cm?: number;
    hip_width_cm?: number;
  };
  estimated_side_depths_cm?: {
    chest_depth_cm?: number;
    waist_depth_cm?: number;
    hip_depth_cm?: number;
  };
  depth_to_width_ratios?: {
    chest_ratio?: number;
    waist_ratio?: number;
    hip_ratio?: number;
  };
  clothing_overhang_deducted_cm?: number;
  quality_feedback?: string;
  chest_cm?: number;
  waist_cm?: number;
  hips_cm?: number;
  inseam_cm?: number;
  shoulder_width_cm?: number;
  recommended_flat_width_cm?: number;
  confidence_level?: 'high' | 'medium' | 'low';
  uncertainty_cm?: number;
  can_improve_with_more_photos?: boolean;
  recommended_next_angle?: string;
  calibration_notes?: string;
  detected_build?: string;
  clothing_bulk_class?: ClothingBulkClass;
  adaptations_applied?: string[];
  frame_summary?: string;
  fit_tips?: string[];
  style_advice?: Partial<FrameStyleAdvice>;
}

export interface FrameStyleAdvice {
  best_top_cuts: string[];
  top_advice: string;
  best_bottom_cuts: string[];
  bottom_advice: string;
}

export interface CalibratedScanOutput {
  photo_usable: boolean;
  detected_department: 'Women' | 'Men' | 'Unisex';
  photos_analyzed: number;
  quality_feedback: string;
  estimated_height_cm: number;
  chest_cm: number;
  waist_cm: number;
  hips_cm: number;
  inseam_cm: number;
  shoulder_width_cm: number;
  recommended_flat_width_cm: number;
  confidence_level: 'high' | 'medium' | 'low';
  uncertainty_cm: number;
  can_improve_with_more_photos: boolean;
  recommended_next_angle: string;
  calibration_notes: string;
  detected_build: string;
  clothing_bulk_class: ClothingBulkClass;
  adaptations_applied: string[];
  frame_summary: string;
  fit_tips: string[];
  style_advice: FrameStyleAdvice;
}

export interface EmpiricalAnchorSummary {
  lines: string[];
  anchorCount: number;
  hasLooseCutOnly?: boolean;
  consensus: {
    chest: number | null;
    waist: number | null;
    hips: number | null;
  };
}

const ALLOWED_FIT_FEELS = new Set(['too_tight', 'perfect', 'too_loose']);
const ALLOWED_GARMENT_TYPES = new Set<BrandAnchorGarmentType>(['top', 'bottom', 'dress']);
const ALLOWED_GARMENT_CUTS = new Set<BrandAnchorCut>(['slim', 'regular', 'relaxed_oversized']);

/**
 * 24 audited brand-department calibration tables with both numerical midpoints (for
 * Bayesian fusion with Gemini vision output) and human-readable chart specifications.
 */
export const BRAND_CALIBRATION_SPECS: Record<string, Record<string, BrandAnchorSpec>> = {
  'Uniqlo (Men)': {
    XS: { chest: 84, waist: 69, label: 'Chest 80-88 cm, Waist 66-72 cm' },
    S: { chest: 92, waist: 74, label: 'Chest 88-96 cm, Waist 72-76 cm' },
    M: { chest: 100, waist: 80, label: 'Chest 96-104 cm, Waist 76-84 cm' },
    L: { chest: 108, waist: 88, label: 'Chest 104-112 cm, Waist 84-92 cm' },
    XL: { chest: 116, waist: 96, label: 'Chest 112-120 cm, Waist 92-100 cm' },
    XXL: { chest: 124, waist: 104, label: 'Chest 120-128 cm, Waist 100-108 cm' },
  },
  'Uniqlo (Women)': {
    XXS: { chest: 75, waist: 56.5, hips: 81.5, label: 'Bust 73-77 cm, Waist 54-59 cm, Hips 78-85 cm' },
    XS: { chest: 80, waist: 62.5, hips: 88, label: 'Bust 77-83 cm, Waist 60-65 cm, Hips 84-92 cm' },
    S: { chest: 83, waist: 68.5, hips: 94, label: 'Bust 80-86 cm, Waist 66-71 cm, Hips 91-97 cm' },
    M: { chest: 89, waist: 74.5, hips: 101, label: 'Bust 86-92 cm, Waist 72-77 cm, Hips 98-104 cm' },
    L: { chest: 95, waist: 81, hips: 108, label: 'Bust 92-98 cm, Waist 78-84 cm, Hips 105-111 cm' },
    XL: { chest: 101, waist: 88, hips: 115, label: 'Bust 98-104 cm, Waist 85-91 cm, Hips 112-118 cm' },
    XXL: { chest: 107, waist: 95, hips: 122, label: 'Bust 104-110 cm, Waist 92-98 cm, Hips 119-125 cm' },
  },
  'Zara (Men)': {
    S: { chest: 93.5, waist: 73.5, label: 'EU 46 · Chest 91-96 cm, Waist 71-76 cm' },
    M: { chest: 98.5, waist: 79, label: 'EU 48 · Chest 96-101 cm, Waist 76-82 cm' },
    L: { chest: 104, waist: 85, label: 'EU 50 · Chest 101-107 cm, Waist 82-88 cm' },
    XL: { chest: 109.5, waist: 91, label: 'EU 52 · Chest 107-112 cm, Waist 88-94 cm' },
    XXL: { chest: 114.5, waist: 97, label: 'EU 54 · Chest 112-117 cm, Waist 94-100 cm' },
  },
  'Zara (Women)': {
    XXS: { chest: 80, waist: 60, hips: 88, label: 'EU 32 · Bust 80 cm, Waist 60 cm, Hips 88 cm' },
    XS: { chest: 82, waist: 62, hips: 90, label: 'EU 34 · Bust 82 cm, Waist 62 cm, Hips 90 cm' },
    S: { chest: 86, waist: 66, hips: 94, label: 'EU 36 · Bust 86 cm, Waist 66 cm, Hips 94 cm' },
    M: { chest: 90, waist: 70, hips: 98, label: 'EU 38 · Bust 90 cm, Waist 70 cm, Hips 98 cm' },
    L: { chest: 96, waist: 76, hips: 104, label: 'EU 40 · Bust 96 cm, Waist 76 cm, Hips 104 cm' },
    XL: { chest: 102, waist: 82, hips: 110, label: 'EU 42 · Bust 102 cm, Waist 82 cm, Hips 110 cm' },
    XXL: { chest: 108, waist: 88, hips: 116, label: 'EU 44 · Bust 108 cm, Waist 88 cm, Hips 116 cm' },
  },
  'H&M (Men)': {
    XS: { chest: 84, waist: 72, label: 'EU 42 · Chest 82-86 cm, Waist 70-74 cm' },
    S: { chest: 90, waist: 78, label: 'EU 44-46 · Chest 86-94 cm, Waist 74-82 cm' },
    M: { chest: 98, waist: 86, label: 'EU 48-50 · Chest 94-102 cm, Waist 82-90 cm' },
    L: { chest: 106, waist: 94, label: 'EU 52-54 · Chest 102-110 cm, Waist 90-98 cm' },
    XL: { chest: 114, waist: 102.5, label: 'EU 56-58 · Chest 110-118 cm, Waist 98-107 cm' },
    XXL: { chest: 122, waist: 111.5, label: 'EU 60-62 · Chest 118-126 cm, Waist 107-116 cm' },
  },
  'H&M (Women)': {
    XXS: { chest: 76, waist: 60, hips: 81, label: 'EU 32 · Bust 74-78 cm, Waist 58-62 cm, Hips 79-83 cm' },
    XS: { chest: 80, waist: 64, hips: 85, label: 'EU 34 · Bust 78-82 cm, Waist 62-66 cm, Hips 83-87 cm' },
    S: { chest: 84, waist: 68, hips: 89, label: 'EU 36 · Bust 82-86 cm, Waist 66-70 cm, Hips 87-91 cm' },
    'S/M': { chest: 88, waist: 72, hips: 92.8, label: 'EU 38 · Bust 86-90 cm, Waist 70-74 cm, Hips 91-94.5 cm' },
    M: { chest: 92, waist: 76, hips: 96, label: 'EU 40 · Bust 90-94 cm, Waist 74-78 cm, Hips 94.5-97.5 cm' },
    'M/L': { chest: 96, waist: 80.3, hips: 99, label: 'EU 42 · Bust 94-98 cm, Waist 78-82.5 cm, Hips 97.5-100.5 cm' },
  },
  'Cotton On (Men)': {
    XS: { chest: 87, waist: 72, label: 'W28 · Chest 85-89 cm, Waist 72 cm' },
    S: { chest: 92.5, waist: 77, label: 'W30 · Chest 90-95 cm, Waist 77 cm' },
    M: { chest: 97.5, waist: 82, label: 'W32 · Chest 95-100 cm, Waist 82 cm' },
    L: { chest: 102.5, waist: 87, label: 'W34 · Chest 100-105 cm, Waist 87 cm' },
    XL: { chest: 108, waist: 92, label: 'W36 · Chest 105-111 cm, Waist 92 cm' },
    XXL: { chest: 113.5, waist: 97, label: 'W38 · Chest 110-117 cm, Waist 97 cm' },
  },
  'Cotton On (Women)': {
    XXS: { chest: 80, waist: 62, hips: 88, label: 'AU 6 · Bust 80 cm, Waist 62 cm, Hips 88 cm' },
    XS: { chest: 85, waist: 67, hips: 93, label: 'AU 8 · Bust 85 cm, Waist 67 cm, Hips 93 cm' },
    S: { chest: 90, waist: 72, hips: 98, label: 'AU 10 · Bust 90 cm, Waist 72 cm, Hips 98 cm' },
    M: { chest: 95, waist: 77, hips: 103, label: 'AU 12 · Bust 95 cm, Waist 77 cm, Hips 103 cm' },
    L: { chest: 101, waist: 83, hips: 109, label: 'AU 14 · Bust 101 cm, Waist 83 cm, Hips 109 cm' },
    XL: { chest: 107, waist: 89, hips: 115, label: 'AU 16 · Bust 107 cm, Waist 89 cm, Hips 115 cm' },
    XXL: { chest: 114, waist: 96, hips: 122, label: 'AU 18 · Bust 114 cm, Waist 96 cm, Hips 122 cm' },
  },
  'Love, Bonito (Women)': {
    XS: { chest: 79.5, waist: 59.5, hips: 86.5, label: 'Bust 78-81 cm, Waist 58-61 cm, Hips 85-88 cm' },
    S: { chest: 83.5, waist: 63.5, hips: 90.5, label: 'Bust 82-85 cm, Waist 62-65 cm, Hips 89-92 cm' },
    M: { chest: 87.5, waist: 67.5, hips: 94.5, label: 'Bust 86-89 cm, Waist 66-69 cm, Hips 93-96 cm' },
    L: { chest: 92, waist: 72, hips: 99, label: 'Bust 90-94 cm, Waist 70-74 cm, Hips 97-101 cm' },
    XL: { chest: 97, waist: 77, hips: 104, label: 'Bust 95-99 cm, Waist 75-79 cm, Hips 102-106 cm' },
  },
  'MUJI (Men)': {
    XS: { chest: 84, waist: 74.5, label: 'Chest 80-88 cm, Waist 73-76 cm' },
    S: { chest: 92, waist: 78.5, label: 'Chest 88-96 cm, Waist 78-79 cm' },
    M: { chest: 100, waist: 81.5, label: 'Chest 96-104 cm, Waist 81-82 cm' },
    L: { chest: 108, waist: 84.3, label: 'Chest 104-112 cm, Waist 83.5-85 cm' },
    XL: { chest: 116, waist: 87.3, label: 'Chest 112-120 cm, Waist 86-88.5 cm' },
  },
  'MUJI (Women)': {
    XS: { chest: 75, waist: 59.5, hips: 83, label: 'Bust 73-77 cm, Waist 58-61 cm, Hips 81-85 cm' },
    S: { chest: 78, waist: 65.5, hips: 86, label: 'Bust 75-81 cm, Waist 64-67 cm, Hips 83-89 cm' },
    M: { chest: 83, waist: 71.5, hips: 91, label: 'Bust 80-86 cm, Waist 70-73 cm, Hips 88-94 cm' },
    L: { chest: 88, waist: 75.5, hips: 96, label: 'Bust 85-91 cm, Waist 74-77 cm, Hips 93-99 cm' },
    XL: { chest: 93, waist: 81, hips: 101, label: 'Bust 90-96 cm, Waist 78-84 cm, Hips 98-104 cm' },
  },
  'COS (Men)': {
    XS: { chest: 90, waist: 76, label: 'EU 44 · Chest 88-92 cm, Waist 74-78 cm' },
    S: { chest: 94, waist: 80, label: 'EU 46 · Chest 92-96 cm, Waist 78-82 cm' },
    M: { chest: 98, waist: 84, label: 'EU 48-50 · Chest 96-100 cm, Waist 82-86 cm' },
    L: { chest: 104, waist: 90, label: 'EU 52 · Chest 100-108 cm, Waist 86-94 cm' },
    XL: { chest: 112, waist: 98, label: 'EU 54 · Chest 108-116 cm, Waist 94-102 cm' },
  },
  'COS (Women)': {
    XS: { chest: 77, waist: 63, hips: 84, label: 'EU 32 · Bust 77 cm, Waist 63 cm, Hips 84 cm' },
    S: { chest: 80, waist: 65, hips: 88, label: 'EU 34 · Bust 80 cm, Waist 65 cm, Hips 88 cm' },
    'S/M': { chest: 84, waist: 68, hips: 92, label: 'EU 36 · Bust 84 cm, Waist 68 cm, Hips 92 cm' },
    M: { chest: 88, waist: 72, hips: 96, label: 'EU 38 · Bust 88 cm, Waist 72 cm, Hips 96 cm' },
    'M/L': { chest: 92, waist: 76, hips: 99, label: 'EU 40 · Bust 92 cm, Waist 76 cm, Hips 98-100 cm' },
    L: { chest: 96, waist: 80, hips: 102, label: 'EU 42 · Bust 96 cm, Waist 80 cm, Hips 102 cm' },
    XL: { chest: 104, waist: 90, hips: 108, label: 'EU 46 · Bust 104 cm, Waist 90 cm, Hips 108 cm' },
  },
  'Mango (Women)': {
    XXS: { chest: 78, waist: 59, hips: 86, label: 'EU 32 · Bust 78 cm, Waist 59 cm, Hips 86 cm' },
    XS: { chest: 82, waist: 62, hips: 90, label: 'EU 34 · Bust 82 cm, Waist 62 cm, Hips 90 cm' },
    S: { chest: 86, waist: 66, hips: 94, label: 'EU 36 · Bust 86 cm, Waist 66 cm, Hips 94 cm' },
    M: { chest: 92, waist: 72, hips: 100, label: 'EU 38 · Bust 92 cm, Waist 72 cm, Hips 100 cm' },
    L: { chest: 98, waist: 78, hips: 106, label: 'EU 40 · Bust 98 cm, Waist 78 cm, Hips 106 cm' },
    XL: { chest: 104, waist: 85, hips: 112, label: 'EU 42 · Bust 104 cm, Waist 85 cm, Hips 112 cm' },
    XXL: { chest: 110, waist: 92, hips: 118, label: 'EU 44 · Bust 110 cm, Waist 92 cm, Hips 118 cm' },
  },
  'Beyond The Vines (Unisex)': {
    XXS: { chest: 78, waist: 58, hips: 83, label: 'Chest 78 cm, Waist 58 cm, Hips 83 cm' },
    XS: { chest: 80, waist: 62.2, hips: 86.4, label: 'Chest 80 cm, Waist 62.2 cm, Hips 86.4 cm' },
    S: { chest: 82.6, waist: 64.8, hips: 88.9, label: 'Chest 82.6 cm, Waist 64.8 cm, Hips 88.9 cm' },
    M: { chest: 86.4, waist: 68.6, hips: 92.7, label: 'Chest 86.4 cm, Waist 68.6 cm, Hips 92.7 cm' },
    L: { chest: 91.4, waist: 73.7, hips: 97.8, label: 'Chest 91.4 cm, Waist 73.7 cm, Hips 97.8 cm' },
    XL: { chest: 96.5, waist: 78.7, hips: 102.9, label: 'Chest 96.5 cm, Waist 78.7 cm, Hips 102.9 cm' },
    XXL: { chest: 101.6, waist: 83.8, hips: 108, label: 'Chest 101.6 cm, Waist 83.8 cm, Hips 108 cm' },
  },
  'Our Second Nature (Women)': {
    XS: { chest: 80, waist: 63, hips: 88, label: 'UK 6 · Bust 76-84 cm, Waist 60-66 cm, Hips 85-91 cm' },
    S: { chest: 85, waist: 68, hips: 93, label: 'UK 8 · Bust 81-89 cm, Waist 65-71 cm, Hips 90-96 cm' },
    M: { chest: 90, waist: 73, hips: 98, label: 'UK 10 · Bust 86-94 cm, Waist 70-76 cm, Hips 95-101 cm' },
    L: { chest: 95, waist: 78, hips: 103, label: 'UK 12 · Bust 91-99 cm, Waist 75-81 cm, Hips 100-106 cm' },
    XL: { chest: 100, waist: 83, hips: 108, label: 'UK 14 · Bust 96-104 cm, Waist 80-86 cm, Hips 105-111 cm' },
  },
  'Nike (Men)': {
    XS: { chest: 85, waist: 71, hips: 85, label: 'Chest 82-88 cm, Waist 69-73 cm, Hips 82-88 cm' },
    S: { chest: 92, waist: 77, hips: 92, label: 'Chest 88-96 cm, Waist 73-81 cm, Hips 88-96 cm' },
    M: { chest: 100, waist: 85, hips: 100, label: 'Chest 96-104 cm, Waist 81-89 cm, Hips 96-104 cm' },
    L: { chest: 108, waist: 93, hips: 108, label: 'Chest 104-112 cm, Waist 89-97 cm, Hips 104-112 cm' },
    XL: { chest: 118, waist: 103, hips: 116, label: 'Chest 112-124 cm, Waist 97-109 cm, Hips 112-120 cm' },
    XXL: { chest: 130, waist: 115, hips: 124, label: 'Chest 124-136 cm, Waist 109-121 cm, Hips 120-128 cm' },
  },
  'Nike (Women)': {
    XS: { chest: 79, waist: 63, hips: 87, label: 'UK 4-6 · Bust 76-82 cm, Waist 60-66 cm, Hips 84-90 cm' },
    S: { chest: 85.5, waist: 69.5, hips: 93.5, label: 'UK 8-10 · Bust 82-89 cm, Waist 66-73 cm, Hips 90-97 cm' },
    M: { chest: 92.5, waist: 76.5, hips: 100.5, label: 'UK 12-14 · Bust 89-96 cm, Waist 73-80 cm, Hips 97-104 cm' },
    L: { chest: 100, waist: 84.5, hips: 108, label: 'UK 16-18 · Bust 96-104 cm, Waist 80-89 cm, Hips 104-112 cm' },
    XL: { chest: 109, waist: 94, hips: 116, label: 'UK 20-22 · Bust 104-114 cm, Waist 89-99 cm, Hips 112-120 cm' },
  },
  'lululemon (Men)': {
    XS: { chest: 89, waist: 74, hips: 89, label: 'Chest 86-91 cm, Waist 71-76 cm, Hips 86-91 cm' },
    S: { chest: 94, waist: 79, hips: 94, label: 'Chest 91-97 cm, Waist 76-81 cm, Hips 91-97 cm' },
    M: { chest: 100.5, waist: 84, hips: 100.5, label: 'Chest 97-104 cm, Waist 81-86 cm, Hips 97-104 cm' },
    L: { chest: 106.5, waist: 90, hips: 106.5, label: 'Chest 104-109 cm, Waist 86-94 cm, Hips 104-109 cm' },
    XL: { chest: 113, waist: 96.5, hips: 112, label: 'Chest 109-117 cm, Waist 94-99 cm, Hips 109-114 cm' },
    XXL: { chest: 120.5, waist: 104, hips: 119, label: 'Chest 117-124 cm, Waist 99-109 cm, Hips 114-124 cm' },
  },
  'lululemon (Women)': {
    XS: { chest: 76, waist: 58.5, hips: 84, label: 'US 2 · Bust 76 cm, Waist 58.5 cm, Hips 84 cm' },
    S: { chest: 81, waist: 63.5, hips: 89, label: 'US 4 · Bust 81 cm, Waist 63.5 cm, Hips 89 cm' },
    'S/M': { chest: 86, waist: 68.5, hips: 94, label: 'US 6 · Bust 86 cm, Waist 68.5 cm, Hips 94 cm' },
    M: { chest: 91.5, waist: 73.5, hips: 99, label: 'US 8 · Bust 91.5 cm, Waist 73.5 cm, Hips 99 cm' },
    L: { chest: 96.5, waist: 78.5, hips: 104, label: 'US 10 · Bust 96.5 cm, Waist 78.5 cm, Hips 104 cm' },
    XL: { chest: 101.5, waist: 84, hips: 109, label: 'US 12 · Bust 101.5 cm, Waist 84 cm, Hips 109 cm' },
  },
  "Levi's (Men)": {
    XS: { chest: 86, waist: 72.5, hips: 89, label: 'W28 · Chest 84-88 cm, Waist 71-74 cm, Hips 87-91 cm' },
    S: { chest: 92.5, waist: 77.5, hips: 94.5, label: 'W30 · Chest 89-96 cm, Waist 76-79 cm, Hips 92-97 cm' },
    M: { chest: 100.5, waist: 82.5, hips: 100, label: 'W32 · Chest 97-104 cm, Waist 81-84 cm, Hips 98-102 cm' },
    L: { chest: 108.5, waist: 87.5, hips: 105.5, label: 'W34 · Chest 105-112 cm, Waist 86-89 cm, Hips 103-108 cm' },
    XL: { chest: 116.5, waist: 94, hips: 112, label: 'W36 · Chest 113-120 cm, Waist 91-97 cm, Hips 109-115 cm' },
  },
  "Levi's (Women)": {
    XS: { chest: 81.5, waist: 63.5, hips: 89, label: 'W25 · Bust 79-84 cm, Waist 62-65 cm, Hips 87-91 cm' },
    S: { chest: 86.5, waist: 68.5, hips: 94, label: 'W27 · Bust 84-89 cm, Waist 67-70 cm, Hips 92-96 cm' },
    M: { chest: 91.5, waist: 73.5, hips: 99, label: 'W29 · Bust 89-94 cm, Waist 72-75 cm, Hips 97-101 cm' },
    L: { chest: 97.5, waist: 79.5, hips: 105, label: 'W31 · Bust 95-100 cm, Waist 78-81 cm, Hips 103-107 cm' },
    XL: { chest: 104, waist: 85.5, hips: 111, label: 'W33 · Bust 101-107 cm, Waist 84-87 cm, Hips 109-113 cm' },
  },
  'Massimo Dutti (Men)': {
    S: { chest: 93, waist: 79, label: 'EU 46 · Chest 91-95 cm, Waist 77-81 cm' },
    M: { chest: 98, waist: 84, label: 'EU 48 · Chest 96-100 cm, Waist 82-86 cm' },
    L: { chest: 103, waist: 89, label: 'EU 50 · Chest 101-105 cm, Waist 87-91 cm' },
    XL: { chest: 108, waist: 94, label: 'EU 52 · Chest 106-110 cm, Waist 92-96 cm' },
    XXL: { chest: 113, waist: 99, label: 'EU 54 · Chest 111-115 cm, Waist 97-101 cm' },
  },
  'Massimo Dutti (Women)': {
    XS: { chest: 82, waist: 62, hips: 90, label: 'EU 34 · Bust 82 cm, Waist 62 cm, Hips 90 cm' },
    S: { chest: 86, waist: 66, hips: 94, label: 'EU 36 · Bust 86 cm, Waist 66 cm, Hips 94 cm' },
    M: { chest: 90, waist: 70, hips: 98, label: 'EU 38 · Bust 90 cm, Waist 70 cm, Hips 98 cm' },
    L: { chest: 96, waist: 76, hips: 104, label: 'EU 40 · Bust 96 cm, Waist 76 cm, Hips 104 cm' },
    XL: { chest: 102, waist: 82, hips: 110, label: 'EU 42 · Bust 102 cm, Waist 82 cm, Hips 110 cm' },
  },
  'Giordano (Men)': {
    XS: { chest: 84, waist: 69, hips: 86, label: 'Chest 80-88 cm, Waist 66-72 cm, Hips 83-89 cm' },
    S: { chest: 90, waist: 74, hips: 91, label: 'Chest 86-94 cm, Waist 71-77 cm, Hips 88-94 cm' },
    M: { chest: 96, waist: 80, hips: 96, label: 'Chest 92-100 cm, Waist 77-83 cm, Hips 93-99 cm' },
    L: { chest: 102, waist: 86, hips: 101, label: 'Chest 98-106 cm, Waist 83-89 cm, Hips 98-104 cm' },
    XL: { chest: 108, waist: 92, hips: 106, label: 'Chest 104-112 cm, Waist 89-95 cm, Hips 103-109 cm' },
    XXL: { chest: 114, waist: 98, hips: 111, label: 'Chest 110-118 cm, Waist 95-101 cm, Hips 108-114 cm' },
  },
  'Giordano (Women)': {
    XS: { chest: 78, waist: 60, hips: 85, label: 'Bust 76-80 cm, Waist 58-62 cm, Hips 83-87 cm' },
    S: { chest: 82, waist: 64, hips: 89, label: 'Bust 80-84 cm, Waist 62-66 cm, Hips 87-91 cm' },
    M: { chest: 86, waist: 68, hips: 93, label: 'Bust 84-88 cm, Waist 66-70 cm, Hips 91-95 cm' },
    L: { chest: 91, waist: 73, hips: 98, label: 'Bust 89-93 cm, Waist 71-75 cm, Hips 96-100 cm' },
    XL: { chest: 96, waist: 78, hips: 103, label: 'Bust 94-98 cm, Waist 76-80 cm, Hips 101-105 cm' },
  },
  'Decathlon (Men)': {
    XS: { chest: 85.5, waist: 73, hips: 88, label: 'Chest 84-87 cm, Waist 71-75 cm, Hips 86-90 cm' },
    S: { chest: 90, waist: 77.5, hips: 93, label: 'Chest 88-91 cm, Waist 76-79 cm, Hips 91-95 cm' },
    M: { chest: 94, waist: 82, hips: 97.5, label: 'Chest 92-95 cm, Waist 80-84 cm, Hips 96-99 cm' },
    L: { chest: 100, waist: 88, hips: 102.5, label: 'Chest 96-103 cm, Waist 85-91 cm, Hips 100-105 cm' },
    XL: { chest: 108.5, waist: 96, hips: 108.5, label: 'Chest 104-113 cm, Waist 92-100 cm, Hips 106-111 cm' },
    XXL: { chest: 118.5, waist: 105.5, hips: 115, label: 'Chest 114-123 cm, Waist 101-110 cm, Hips 112-118 cm' },
  },
  'Decathlon (Women)': {
    XS: { chest: 80, waist: 63, hips: 88, label: 'Bust 78-82 cm, Waist 61-65 cm, Hips 86-90 cm' },
    S: { chest: 85.5, waist: 68.5, hips: 93.5, label: 'Bust 83-88 cm, Waist 66-71 cm, Hips 91-96 cm' },
    M: { chest: 91.5, waist: 74.5, hips: 99.5, label: 'Bust 89-94 cm, Waist 72-77 cm, Hips 97-102 cm' },
    L: { chest: 98, waist: 81, hips: 105.5, label: 'Bust 95-101 cm, Waist 78-84 cm, Hips 103-108 cm' },
    XL: { chest: 105.5, waist: 88.5, hips: 112.5, label: 'Bust 102-109 cm, Waist 85-92 cm, Hips 109-116 cm' },
  },
  'Pull&Bear (Men)': {
    XS: { chest: 88.5, waist: 72.5, hips: 89, label: 'EU 44 · Chest 86-91 cm, Waist 70-75 cm, Hips 87-91 cm' },
    S: { chest: 93.5, waist: 77.5, hips: 94, label: 'EU 46 · Chest 91-96 cm, Waist 75-80 cm, Hips 92-96 cm' },
    M: { chest: 98.5, waist: 82.5, hips: 99, label: 'EU 48 · Chest 96-101 cm, Waist 80-85 cm, Hips 97-101 cm' },
    L: { chest: 104, waist: 88, hips: 104, label: 'EU 50 · Chest 101-107 cm, Waist 85-91 cm, Hips 102-106 cm' },
    XL: { chest: 109.5, waist: 93.5, hips: 109, label: 'EU 52 · Chest 107-112 cm, Waist 91-96 cm, Hips 107-111 cm' },
  },
  'Pull&Bear (Women)': {
    XS: { chest: 82, waist: 62, hips: 90, label: 'EU 34 · Bust 82 cm, Waist 62 cm, Hips 90 cm' },
    S: { chest: 86, waist: 66, hips: 94, label: 'EU 36 · Bust 86 cm, Waist 66 cm, Hips 94 cm' },
    M: { chest: 90, waist: 70, hips: 98, label: 'EU 38 · Bust 90 cm, Waist 70 cm, Hips 98 cm' },
    L: { chest: 96, waist: 76, hips: 104, label: 'EU 40 · Bust 96 cm, Waist 76 cm, Hips 104 cm' },
    XL: { chest: 102, waist: 82, hips: 110, label: 'EU 42 · Bust 102 cm, Waist 82 cm, Hips 110 cm' },
  },
  'Adidas (Men)': {
    XS: { chest: 84.5, waist: 73, hips: 84, label: 'Chest 82-87 cm, Waist 71-75 cm, Hips 82-86 cm' },
    S: { chest: 90.5, waist: 78.5, hips: 90, label: 'Chest 88-94 cm, Waist 76-82 cm, Hips 87-93 cm' },
    M: { chest: 98, waist: 86, hips: 97.5, label: 'Chest 95-102 cm, Waist 83-90 cm, Hips 94-101 cm' },
    L: { chest: 107, waist: 95, hips: 106, label: 'Chest 103-111 cm, Waist 91-99 cm, Hips 102-110 cm' },
    XL: { chest: 116.5, waist: 104.5, hips: 115, label: 'Chest 112-121 cm, Waist 100-109 cm, Hips 111-119 cm' },
    XXL: { chest: 127, waist: 115, hips: 124, label: 'Chest 122-132 cm, Waist 110-121 cm, Hips 120-128 cm' },
  },
  'Adidas (Women)': {
    XS: { chest: 79, waist: 63, hips: 88, label: 'UK 4-6 · Bust 77-82 cm, Waist 61-66 cm, Hips 86-91 cm' },
    S: { chest: 85.5, waist: 69.5, hips: 94.5, label: 'UK 8-10 · Bust 83-88 cm, Waist 67-72 cm, Hips 92-97 cm' },
    M: { chest: 91.5, waist: 75.5, hips: 100.5, label: 'UK 12-14 · Bust 89-94 cm, Waist 73-78 cm, Hips 98-103 cm' },
    L: { chest: 98, waist: 82, hips: 107, label: 'UK 16-18 · Bust 95-101 cm, Waist 79-85 cm, Hips 104-110 cm' },
    XL: { chest: 105.5, waist: 90, hips: 114, label: 'UK 20-22 · Bust 102-109 cm, Waist 86-94 cm, Hips 111-117 cm' },
  },
  'Benjamin Barker (Men)': {
    XS: { chest: 86, waist: 71, hips: 88, label: 'Chest 84-88 cm, Waist 69-73 cm, Hips 86-90 cm' },
    S: { chest: 91.5, waist: 76, hips: 93, label: 'Chest 89-94 cm, Waist 74-78 cm, Hips 91-95 cm' },
    M: { chest: 97, waist: 81.5, hips: 98, label: 'Chest 95-99 cm, Waist 79-84 cm, Hips 96-100 cm' },
    L: { chest: 103, waist: 87, hips: 103, label: 'Chest 100-106 cm, Waist 85-89 cm, Hips 101-105 cm' },
    XL: { chest: 109, waist: 92.5, hips: 108, label: 'Chest 107-111 cm, Waist 90-95 cm, Hips 106-110 cm' },
    XXL: { chest: 115, waist: 98, hips: 113, label: 'Chest 112-118 cm, Waist 96-100 cm, Hips 111-115 cm' },
  },
  "The Editor's Market (Women)": {
    XXS: { chest: 76.5, waist: 58, hips: 84, label: 'Bust 75-78 cm, Waist 56-60 cm, Hips 82-86 cm' },
    XS: { chest: 80.5, waist: 62, hips: 88, label: 'Bust 79-82 cm, Waist 60-64 cm, Hips 86-90 cm' },
    S: { chest: 84.5, waist: 66, hips: 92, label: 'Bust 83-86 cm, Waist 64-68 cm, Hips 90-94 cm' },
    M: { chest: 89, waist: 70.5, hips: 96.5, label: 'Bust 87-91 cm, Waist 69-72 cm, Hips 95-98 cm' },
    L: { chest: 94, waist: 75.5, hips: 101.5, label: 'Bust 92-96 cm, Waist 73-78 cm, Hips 99-104 cm' },
    XL: { chest: 99.5, waist: 81, hips: 107, label: 'Bust 97-102 cm, Waist 79-83 cm, Hips 105-109 cm' },
  },
  'The Tinsel Rack (Women)': {
    XXS: { chest: 77, waist: 59, hips: 85, label: 'UK 4 · Bust 75-79 cm, Waist 57-61 cm, Hips 83-87 cm' },
    XS: { chest: 81, waist: 63, hips: 89, label: 'UK 6 · Bust 79-83 cm, Waist 61-65 cm, Hips 87-91 cm' },
    S: { chest: 85, waist: 67, hips: 93, label: 'UK 8 · Bust 83-87 cm, Waist 65-69 cm, Hips 91-95 cm' },
    M: { chest: 90, waist: 72, hips: 98, label: 'UK 10 · Bust 88-92 cm, Waist 70-74 cm, Hips 96-100 cm' },
    L: { chest: 95, waist: 77, hips: 103, label: 'UK 12 · Bust 93-97 cm, Waist 75-79 cm, Hips 101-105 cm' },
    XL: { chest: 100, waist: 82, hips: 108, label: 'UK 14 · Bust 98-102 cm, Waist 80-84 cm, Hips 106-110 cm' },
  },
  'In Good Company (Women)': {
    XS: { chest: 81, waist: 64, hips: 89, label: 'Bust 79-83 cm, Waist 62-66 cm, Hips 87-91 cm' },
    S: { chest: 85, waist: 68, hips: 93, label: 'Bust 83-87 cm, Waist 66-70 cm, Hips 91-95 cm' },
    M: { chest: 90, waist: 73, hips: 98, label: 'Bust 88-92 cm, Waist 71-75 cm, Hips 96-100 cm' },
    L: { chest: 96, waist: 79, hips: 104, label: 'Bust 94-98 cm, Waist 77-81 cm, Hips 102-106 cm' },
    XL: { chest: 102, waist: 85, hips: 110, label: 'Bust 100-104 cm, Waist 83-87 cm, Hips 108-112 cm' },
  },
  'In Good Company (Men)': {
    XS: { chest: 88, waist: 74, hips: 90, label: 'Chest 86-90 cm, Waist 72-76 cm, Hips 88-92 cm' },
    S: { chest: 94, waist: 79, hips: 95, label: 'Chest 92-96 cm, Waist 77-81 cm, Hips 93-97 cm' },
    M: { chest: 100, waist: 84, hips: 100, label: 'Chest 98-102 cm, Waist 82-86 cm, Hips 98-102 cm' },
    L: { chest: 106, waist: 90, hips: 106, label: 'Chest 104-108 cm, Waist 88-92 cm, Hips 104-108 cm' },
    XL: { chest: 112, waist: 96, hips: 112, label: 'Chest 110-114 cm, Waist 94-98 cm, Hips 110-114 cm' },
  },
  'Everlane (Women)': {
    XXS: { chest: 79, waist: 61, hips: 86.5, label: 'US 00 · Bust 77-81 cm, Waist 59-63 cm, Hips 84-89 cm' },
    XS: { chest: 84, waist: 66, hips: 91.5, label: 'US 0-2 · Bust 82-86 cm, Waist 64-68 cm, Hips 89-94 cm' },
    S: { chest: 89, waist: 71, hips: 96.5, label: 'US 4-6 · Bust 87-91 cm, Waist 69-73 cm, Hips 94-99 cm' },
    M: { chest: 94, waist: 76, hips: 101.5, label: 'US 8-10 · Bust 92-96 cm, Waist 74-78 cm, Hips 99-104 cm' },
    L: { chest: 101.5, waist: 84, hips: 109, label: 'US 12-14 · Bust 99-104 cm, Waist 81-87 cm, Hips 106-112 cm' },
    XL: { chest: 109, waist: 91.5, hips: 117, label: 'US 16 · Bust 106-112 cm, Waist 89-94 cm, Hips 114-120 cm' },
  },
  'Everlane (Men)': {
    XS: { chest: 89, waist: 73.5, hips: 90, label: 'Chest 86-91 cm, Waist 71-76 cm, Hips 88-92 cm' },
    S: { chest: 94, waist: 78.5, hips: 95, label: 'Chest 91-97 cm, Waist 76-81 cm, Hips 93-97 cm' },
    M: { chest: 100.5, waist: 84, hips: 100.5, label: 'Chest 97-104 cm, Waist 81-87 cm, Hips 98-103 cm' },
    L: { chest: 108, waist: 91.5, hips: 106.5, label: 'Chest 104-112 cm, Waist 89-94 cm, Hips 104-109 cm' },
    XL: { chest: 115.5, waist: 99, hips: 113, label: 'Chest 112-119 cm, Waist 96-102 cm, Hips 110-116 cm' },
    XXL: { chest: 123, waist: 106.5, hips: 119.5, label: 'Chest 119-127 cm, Waist 104-109 cm, Hips 117-122 cm' },
  },
  'Alo Yoga (Unisex)': {
    XXS: { chest: 79, waist: 60, hips: 85, label: 'Bust 76-81 cm, Waist 58-62 cm, Hips 83-87 cm' },
    XS: { chest: 84, waist: 65, hips: 90, label: 'Bust 81-86 cm, Waist 63-67 cm, Hips 88-92 cm' },
    S: { chest: 89, waist: 70, hips: 95.5, label: 'Bust 86-91 cm, Waist 68-72 cm, Hips 93-98 cm' },
    M: { chest: 94, waist: 75.5, hips: 101.5, label: 'Bust 91-97 cm, Waist 73-78 cm, Hips 99-104 cm' },
    L: { chest: 101.5, waist: 83, hips: 109, label: 'Bust 98-105 cm, Waist 80-86 cm, Hips 106-112 cm' },
    XL: { chest: 109, waist: 91.5, hips: 117, label: 'Bust 106-112 cm, Waist 89-94 cm, Hips 114-120 cm' },
  },
  'Stüssy (Unisex)': {
    XS: { chest: 89, waist: 73.5, hips: 90, label: 'Chest 86-92 cm, Waist 71-76 cm, Hips 88-92 cm' },
    S: { chest: 95, waist: 78.5, hips: 95.5, label: 'Chest 92-98 cm, Waist 76-81 cm, Hips 93-98 cm' },
    M: { chest: 101.5, waist: 84, hips: 101.5, label: 'Chest 98-105 cm, Waist 81-87 cm, Hips 99-104 cm' },
    L: { chest: 108, waist: 90, hips: 107, label: 'Chest 105-111 cm, Waist 87-93 cm, Hips 104-110 cm' },
    XL: { chest: 115.5, waist: 96.5, hips: 113, label: 'Chest 112-119 cm, Waist 94-99 cm, Hips 110-116 cm' },
    XXL: { chest: 123, waist: 104, hips: 119.5, label: 'Chest 119-127 cm, Waist 101-107 cm, Hips 117-122 cm' },
  },
  'True Classic (Men)': {
    S: { chest: 94, waist: 77.5, hips: 94, label: 'Chest 91-97 cm, Waist 75-80 cm, Hips 92-96 cm' },
    M: { chest: 100.5, waist: 84, hips: 100, label: 'Chest 97-104 cm, Waist 81-87 cm, Hips 98-102 cm' },
    L: { chest: 108, waist: 91.5, hips: 106.5, label: 'Chest 104-112 cm, Waist 89-94 cm, Hips 104-109 cm' },
    XL: { chest: 115.5, waist: 99, hips: 113, label: 'Chest 112-119 cm, Waist 96-102 cm, Hips 110-116 cm' },
    XXL: { chest: 123, waist: 106.5, hips: 119.5, label: 'Chest 119-127 cm, Waist 104-109 cm, Hips 117-122 cm' },
  },
  'Taylor Stitch (Men)': {
    XS: { chest: 91.5, waist: 75, hips: 91.5, label: '36 · Chest 89-94 cm, Waist 72-78 cm, Hips 89-94 cm' },
    S: { chest: 96.5, waist: 80, hips: 96.5, label: '38 · Chest 94-99 cm, Waist 77-83 cm, Hips 94-99 cm' },
    M: { chest: 101.5, waist: 85, hips: 101.5, label: '40 · Chest 99-104 cm, Waist 82-88 cm, Hips 99-104 cm' },
    L: { chest: 106.5, waist: 90, hips: 106.5, label: '42 · Chest 104-109 cm, Waist 87-93 cm, Hips 104-109 cm' },
    XL: { chest: 112, waist: 95.5, hips: 112, label: '44 · Chest 109-115 cm, Waist 93-98 cm, Hips 109-115 cm' },
    XXL: { chest: 117, waist: 101.5, hips: 117, label: '46 · Chest 114-120 cm, Waist 99-104 cm, Hips 114-120 cm' },
  },
  'YoungLA (Unisex)': {
    XS: { chest: 86.5, waist: 71, hips: 89, label: 'Chest 84-89 cm, Waist 69-73 cm, Hips 87-91 cm' },
    S: { chest: 92.5, waist: 76, hips: 94, label: 'Chest 90-95 cm, Waist 74-78 cm, Hips 92-96 cm' },
    M: { chest: 99, waist: 82.5, hips: 100, label: 'Chest 96-102 cm, Waist 80-85 cm, Hips 98-102 cm' },
    L: { chest: 106.5, waist: 89, hips: 106, label: 'Chest 103-110 cm, Waist 86-92 cm, Hips 103-109 cm' },
    XL: { chest: 114.5, waist: 96.5, hips: 112.5, label: 'Chest 111-118 cm, Waist 94-99 cm, Hips 110-115 cm' },
    XXL: { chest: 122, waist: 104, hips: 119, label: 'Chest 118-126 cm, Waist 101-107 cm, Hips 116-122 cm' },
  },
  'Fear of God (Unisex)': {
    XXS: { chest: 84, waist: 68.5, hips: 87.5, label: 'Chest 81-87 cm, Waist 66-71 cm, Hips 85-90 cm' },
    XS: { chest: 89, waist: 73.5, hips: 92.5, label: 'Chest 86-92 cm, Waist 71-76 cm, Hips 90-95 cm' },
    S: { chest: 95.5, waist: 79, hips: 98, label: 'Chest 92-99 cm, Waist 76-82 cm, Hips 95-101 cm' },
    M: { chest: 101.5, waist: 85, hips: 103.5, label: 'Chest 98-105 cm, Waist 82-88 cm, Hips 101-106 cm' },
    L: { chest: 108, waist: 91.5, hips: 109, label: 'Chest 105-111 cm, Waist 89-94 cm, Hips 106-112 cm' },
    XL: { chest: 115.5, waist: 99, hips: 115.5, label: 'Chest 112-119 cm, Waist 96-102 cm, Hips 113-118 cm' },
    XXL: { chest: 123, waist: 106.5, hips: 122, label: 'Chest 119-127 cm, Waist 104-109 cm, Hips 119-125 cm' },
  },
  'Princess Polly (Women)': {
    XXS: { chest: 79, waist: 61, hips: 87, label: 'US 0 · Bust 77-81 cm, Waist 59-63 cm, Hips 85-89 cm' },
    XS: { chest: 83, waist: 65, hips: 91, label: 'US 2 · Bust 81-85 cm, Waist 63-67 cm, Hips 89-93 cm' },
    S: { chest: 87, waist: 69, hips: 95, label: 'US 4 · Bust 85-89 cm, Waist 67-71 cm, Hips 93-97 cm' },
    M: { chest: 91.5, waist: 73.5, hips: 99.5, label: 'US 6 · Bust 89-94 cm, Waist 71-76 cm, Hips 97-102 cm' },
    L: { chest: 97.5, waist: 79.5, hips: 105.5, label: 'US 8-10 · Bust 95-100 cm, Waist 77-82 cm, Hips 103-108 cm' },
    XL: { chest: 104, waist: 86, hips: 112, label: 'US 12 · Bust 101-107 cm, Waist 83-89 cm, Hips 109-115 cm' },
  },
  'Oh Polly (Women)': {
    XXS: { chest: 78.5, waist: 60.5, hips: 86.5, label: 'UK 4 · Bust 77-80 cm, Waist 59-62 cm, Hips 85-88 cm' },
    XS: { chest: 82, waist: 64, hips: 90, label: 'UK 6 · Bust 80-84 cm, Waist 62-66 cm, Hips 88-92 cm' },
    S: { chest: 86, waist: 68, hips: 94, label: 'UK 8 · Bust 84-88 cm, Waist 66-70 cm, Hips 92-96 cm' },
    M: { chest: 91, waist: 73, hips: 99, label: 'UK 10 · Bust 89-93 cm, Waist 71-75 cm, Hips 97-101 cm' },
    L: { chest: 97, waist: 79, hips: 105, label: 'UK 12-14 · Bust 95-99 cm, Waist 77-81 cm, Hips 103-107 cm' },
    XL: { chest: 103.5, waist: 85.5, hips: 111.5, label: 'UK 16 · Bust 101-106 cm, Waist 83-88 cm, Hips 109-114 cm' },
  },
  'Represent (Men)': {
    XS: { chest: 90, waist: 74, hips: 91, label: 'Chest 88-92 cm, Waist 72-76 cm, Hips 89-93 cm' },
    S: { chest: 95, waist: 79, hips: 96, label: 'Chest 93-97 cm, Waist 77-81 cm, Hips 94-98 cm' },
    M: { chest: 101, waist: 84.5, hips: 101.5, label: 'Chest 99-103 cm, Waist 82-87 cm, Hips 99-104 cm' },
    L: { chest: 107, waist: 90.5, hips: 107, label: 'Chest 105-109 cm, Waist 88-93 cm, Hips 105-109 cm' },
    XL: { chest: 113.5, waist: 96.5, hips: 113, label: 'Chest 111-116 cm, Waist 94-99 cm, Hips 110-116 cm' },
    XXL: { chest: 120.5, waist: 103, hips: 119.5, label: 'Chest 118-123 cm, Waist 100-106 cm, Hips 117-122 cm' },
  },
  'Reigning Champ (Men)': {
    XS: { chest: 89, waist: 73.5, hips: 90, label: 'Chest 86-92 cm, Waist 71-76 cm, Hips 88-92 cm' },
    S: { chest: 94, waist: 78.5, hips: 95, label: 'Chest 91-97 cm, Waist 76-81 cm, Hips 93-97 cm' },
    M: { chest: 100.5, waist: 84, hips: 100.5, label: 'Chest 97-104 cm, Waist 81-87 cm, Hips 98-103 cm' },
    L: { chest: 106.5, waist: 90, hips: 106.5, label: 'Chest 103-110 cm, Waist 87-93 cm, Hips 104-109 cm' },
    XL: { chest: 113, waist: 96.5, hips: 112.5, label: 'Chest 110-116 cm, Waist 94-99 cm, Hips 110-115 cm' },
    XXL: { chest: 120.5, waist: 104, hips: 119, label: 'Chest 117-124 cm, Waist 101-107 cm, Hips 116-122 cm' },
  },
  'PANGAIA (Men)': {
    XS: { chest: 89, waist: 74, hips: 91, label: 'Chest 86-92 cm, Waist 71-77 cm, Hips 88-94 cm' },
    S: { chest: 95, waist: 80, hips: 97, label: 'Chest 92-98 cm, Waist 77-83 cm, Hips 94-100 cm' },
    M: { chest: 101, waist: 86, hips: 103, label: 'Chest 98-104 cm, Waist 83-89 cm, Hips 100-106 cm' },
    L: { chest: 107, waist: 92, hips: 109, label: 'Chest 104-110 cm, Waist 89-95 cm, Hips 106-112 cm' },
    XL: { chest: 114, waist: 99, hips: 115, label: 'Chest 111-117 cm, Waist 96-102 cm, Hips 112-118 cm' },
    XXL: { chest: 121, waist: 106, hips: 121, label: 'Chest 118-124 cm, Waist 103-109 cm, Hips 118-124 cm' },
  },
  'PANGAIA (Women)': {
    XXS: { chest: 79, waist: 61, hips: 87, label: 'Bust 77-81 cm, Waist 59-63 cm, Hips 85-89 cm' },
    XS: { chest: 83, waist: 65, hips: 91, label: 'Bust 81-85 cm, Waist 63-67 cm, Hips 89-93 cm' },
    S: { chest: 88, waist: 70, hips: 96, label: 'Bust 86-90 cm, Waist 68-72 cm, Hips 94-98 cm' },
    M: { chest: 93, waist: 75, hips: 101, label: 'Bust 91-95 cm, Waist 73-77 cm, Hips 99-103 cm' },
    L: { chest: 99, waist: 81, hips: 107, label: 'Bust 97-101 cm, Waist 79-83 cm, Hips 105-109 cm' },
    XL: { chest: 105, waist: 87, hips: 113, label: 'Bust 103-107 cm, Waist 85-89 cm, Hips 111-115 cm' },
  },
  'Marine Layer (Men)': {
    XS: { chest: 89, waist: 73.5, hips: 90, label: 'Chest 86-91 cm, Waist 71-76 cm, Hips 88-92 cm' },
    S: { chest: 94, waist: 78.5, hips: 95, label: 'Chest 91-97 cm, Waist 76-81 cm, Hips 93-97 cm' },
    M: { chest: 100.5, waist: 84, hips: 100.5, label: 'Chest 97-104 cm, Waist 81-87 cm, Hips 98-103 cm' },
    L: { chest: 108, waist: 91.5, hips: 106.5, label: 'Chest 104-112 cm, Waist 89-94 cm, Hips 104-109 cm' },
    XL: { chest: 115.5, waist: 99, hips: 113, label: 'Chest 112-119 cm, Waist 96-102 cm, Hips 110-116 cm' },
    XXL: { chest: 123, waist: 106.5, hips: 119.5, label: 'Chest 119-127 cm, Waist 104-109 cm, Hips 117-122 cm' },
  },
  'Marine Layer (Women)': {
    XS: { chest: 82.5, waist: 64.5, hips: 90, label: 'Bust 80-85 cm, Waist 62-67 cm, Hips 88-92 cm' },
    S: { chest: 87.5, waist: 69.5, hips: 95, label: 'Bust 85-90 cm, Waist 67-72 cm, Hips 93-97 cm' },
    M: { chest: 92.5, waist: 74.5, hips: 100, label: 'Bust 90-95 cm, Waist 72-77 cm, Hips 98-102 cm' },
    L: { chest: 99, waist: 81, hips: 106.5, label: 'Bust 96-102 cm, Waist 78-84 cm, Hips 104-109 cm' },
    XL: { chest: 106.5, waist: 89, hips: 114, label: 'Bust 103-110 cm, Waist 86-92 cm, Hips 111-117 cm' },
  },
  'Outdoor Voices (Unisex)': {
    XXS: { chest: 79, waist: 61, hips: 86.5, label: 'Bust 76-81 cm, Waist 58-63 cm, Hips 84-89 cm' },
    XS: { chest: 84, waist: 66, hips: 91.5, label: 'Bust 81-86 cm, Waist 63-68 cm, Hips 89-94 cm' },
    S: { chest: 89, waist: 71, hips: 96.5, label: 'Bust 86-91 cm, Waist 68-73 cm, Hips 94-99 cm' },
    M: { chest: 94, waist: 76, hips: 101.5, label: 'Bust 91-97 cm, Waist 74-79 cm, Hips 99-104 cm' },
    L: { chest: 101.5, waist: 84, hips: 109, label: 'Bust 98-105 cm, Waist 81-87 cm, Hips 106-112 cm' },
    XL: { chest: 109, waist: 91.5, hips: 117, label: 'Bust 106-112 cm, Waist 89-94 cm, Hips 114-120 cm' },
  },
  'Aelfric Eden (Unisex)': {
    XS: { chest: 86, waist: 70, hips: 89, label: 'Chest 83-89 cm, Waist 67-73 cm, Hips 86-92 cm' },
    S: { chest: 92, waist: 76, hips: 95, label: 'Chest 89-95 cm, Waist 73-79 cm, Hips 92-98 cm' },
    M: { chest: 98, waist: 82, hips: 101, label: 'Chest 95-101 cm, Waist 79-85 cm, Hips 98-104 cm' },
    L: { chest: 105, waist: 89, hips: 107, label: 'Chest 102-108 cm, Waist 86-92 cm, Hips 104-110 cm' },
    XL: { chest: 112, waist: 96, hips: 113, label: 'Chest 109-115 cm, Waist 93-99 cm, Hips 110-116 cm' },
    XXL: { chest: 119, waist: 103, hips: 119, label: 'Chest 116-122 cm, Waist 100-106 cm, Hips 116-122 cm' },
  },
  'Subdued (Women)': {
    XXS: { chest: 78, waist: 60, hips: 85, label: 'IT 36 · Bust 76-80 cm, Waist 58-62 cm, Hips 83-87 cm' },
    XS: { chest: 82, waist: 64, hips: 89, label: 'IT 38 · Bust 80-84 cm, Waist 62-66 cm, Hips 87-91 cm' },
    S: { chest: 86, waist: 68, hips: 93, label: 'IT 40 · Bust 84-88 cm, Waist 66-70 cm, Hips 91-95 cm' },
    M: { chest: 90, waist: 72, hips: 97, label: 'IT 42 · Bust 88-92 cm, Waist 70-74 cm, Hips 95-99 cm' },
    L: { chest: 95, waist: 77, hips: 102, label: 'IT 44 · Bust 93-97 cm, Waist 75-79 cm, Hips 100-104 cm' },
  },
  'White Fox (Women)': {
    XXS: { chest: 77.5, waist: 59.5, hips: 85.5, label: 'AU 4 · Bust 75-80 cm, Waist 57-62 cm, Hips 83-88 cm' },
    XS: { chest: 81.5, waist: 63.5, hips: 89.5, label: 'AU 6 · Bust 79-84 cm, Waist 61-66 cm, Hips 87-92 cm' },
    S: { chest: 86, waist: 68, hips: 94, label: 'AU 8 · Bust 84-88 cm, Waist 66-70 cm, Hips 92-96 cm' },
    M: { chest: 91, waist: 73, hips: 99, label: 'AU 10 · Bust 89-93 cm, Waist 71-75 cm, Hips 97-101 cm' },
    L: { chest: 96.5, waist: 78.5, hips: 104.5, label: 'AU 12 · Bust 94-99 cm, Waist 76-81 cm, Hips 102-107 cm' },
    XL: { chest: 102.5, waist: 84.5, hips: 110.5, label: 'AU 14 · Bust 100-105 cm, Waist 82-87 cm, Hips 108-113 cm' },
  },
  'Brandy Melville (Women)': {
    XS: { chest: 80, waist: 62, hips: 87.5, label: 'Bust 78-82 cm, Waist 60-64 cm, Hips 85-90 cm' },
    OS: { chest: 84.5, waist: 66.5, hips: 92, label: 'XS/S · Bust 81-88 cm, Waist 63-70 cm, Hips 89-95 cm' },
    'S/M': { chest: 89.5, waist: 71.5, hips: 97, label: 'Bust 87-92 cm, Waist 69-74 cm, Hips 94-100 cm' },
  },
  'Skylar (Unisex)': {
    XS: { chest: 86, waist: 69, hips: 89, label: 'Chest 83-89 cm, Waist 66-72 cm, Hips 86-92 cm' },
    S: { chest: 92, waist: 75, hips: 95, label: 'Chest 89-95 cm, Waist 72-78 cm, Hips 92-98 cm' },
    M: { chest: 98.5, waist: 81.5, hips: 101, label: 'Chest 95-102 cm, Waist 78-85 cm, Hips 98-104 cm' },
    L: { chest: 105.5, waist: 88.5, hips: 107.5, label: 'Chest 102-109 cm, Waist 85-92 cm, Hips 104-111 cm' },
    XL: { chest: 113, waist: 96, hips: 114, label: 'Chest 109-117 cm, Waist 92-100 cm, Hips 111-117 cm' },
    XXL: { chest: 120.5, waist: 103.5, hips: 120.5, label: 'Chest 117-124 cm, Waist 100-107 cm, Hips 117-124 cm' },
  },
  'Edikted (Women)': {
    XXS: { chest: 78.5, waist: 60.5, hips: 86.5, label: 'US 0 · Bust 76-81 cm, Waist 58-63 cm, Hips 84-89 cm' },
    XS: { chest: 82.5, waist: 64.5, hips: 90.5, label: 'US 2 · Bust 80-85 cm, Waist 62-67 cm, Hips 88-93 cm' },
    S: { chest: 87, waist: 69, hips: 95, label: 'US 4 · Bust 85-89 cm, Waist 67-71 cm, Hips 93-97 cm' },
    M: { chest: 92, waist: 74, hips: 100, label: 'US 6 · Bust 90-94 cm, Waist 72-76 cm, Hips 98-102 cm' },
    L: { chest: 98, waist: 80, hips: 106, label: 'US 8-10 · Bust 95-101 cm, Waist 77-83 cm, Hips 103-109 cm' },
    XL: { chest: 104.5, waist: 86.5, hips: 112.5, label: 'US 12 · Bust 101-108 cm, Waist 83-90 cm, Hips 109-116 cm' },
  },
  'Puma (Men)': {
    XS: { chest: 86, waist: 72, hips: 88, label: 'Chest 83-89 cm, Waist 69-75 cm, Hips 85-91 cm' },
    S: { chest: 93, waist: 79, hips: 94, label: 'Chest 90-96 cm, Waist 76-82 cm, Hips 91-97 cm' },
    M: { chest: 100, waist: 85, hips: 100, label: 'Chest 97-103 cm, Waist 82-88 cm, Hips 97-103 cm' },
    L: { chest: 107, waist: 92, hips: 106, label: 'Chest 104-110 cm, Waist 89-95 cm, Hips 103-109 cm' },
    XL: { chest: 115, waist: 100, hips: 113, label: 'Chest 111-119 cm, Waist 96-104 cm, Hips 109-117 cm' },
    XXL: { chest: 123, waist: 108, hips: 120, label: 'Chest 119-127 cm, Waist 104-112 cm, Hips 116-124 cm' },
  },
  'Puma (Women)': {
    XS: { chest: 80.5, waist: 64.5, hips: 88.5, label: 'Bust 78-83 cm, Waist 62-67 cm, Hips 86-91 cm' },
    S: { chest: 86, waist: 70, hips: 94, label: 'Bust 83-89 cm, Waist 67-73 cm, Hips 91-97 cm' },
    M: { chest: 92, waist: 76, hips: 100, label: 'Bust 89-95 cm, Waist 73-79 cm, Hips 97-103 cm' },
    L: { chest: 98.5, waist: 82.5, hips: 106.5, label: 'Bust 95-102 cm, Waist 79-86 cm, Hips 103-110 cm' },
    XL: { chest: 105.5, waist: 90, hips: 113.5, label: 'Bust 102-109 cm, Waist 86-94 cm, Hips 110-117 cm' },
  },
  'Playdress (Women)': {
    XS: { chest: 79.5, waist: 61.5, hips: 87, label: 'UK 6 · Bust 77-82 cm, Waist 59-64 cm, Hips 85-89 cm' },
    S: { chest: 83.5, waist: 65.5, hips: 91.5, label: 'UK 8 · Bust 81-86 cm, Waist 63-68 cm, Hips 89-94 cm' },
    M: { chest: 88.5, waist: 70.5, hips: 96.5, label: 'UK 10 · Bust 86-91 cm, Waist 68-73 cm, Hips 94-99 cm' },
    L: { chest: 93.5, waist: 75.5, hips: 101.5, label: 'UK 12 · Bust 91-96 cm, Waist 73-78 cm, Hips 99-104 cm' },
    XL: { chest: 99, waist: 81, hips: 107, label: 'UK 14 · Bust 96-102 cm, Waist 78-84 cm, Hips 104-110 cm' },
  },
  'Graye Studio (Unisex)': {
    XS: { chest: 85, waist: 70, hips: 88, label: 'Chest 82-88 cm, Waist 67-73 cm, Hips 85-91 cm' },
    S: { chest: 91, waist: 75, hips: 93, label: 'Chest 88-94 cm, Waist 72-78 cm, Hips 90-96 cm' },
    M: { chest: 97.5, waist: 81, hips: 99, label: 'Chest 94-101 cm, Waist 78-84 cm, Hips 96-102 cm' },
    L: { chest: 104.5, waist: 87.5, hips: 105, label: 'Chest 101-108 cm, Waist 84-91 cm, Hips 102-108 cm' },
    XL: { chest: 112, waist: 94.5, hips: 111.5, label: 'Chest 108-116 cm, Waist 91-98 cm, Hips 108-115 cm' },
  },
  'BAPE (Unisex)': {
    XS: { chest: 84, waist: 69, hips: 87, label: 'Chest 81-87 cm, Waist 66-72 cm, Hips 84-90 cm' },
    S: { chest: 90, waist: 75, hips: 93, label: 'Chest 87-93 cm, Waist 72-78 cm, Hips 90-96 cm' },
    M: { chest: 96.5, waist: 81, hips: 99, label: 'Chest 93-100 cm, Waist 78-84 cm, Hips 96-102 cm' },
    L: { chest: 103.5, waist: 88, hips: 105, label: 'Chest 100-107 cm, Waist 85-91 cm, Hips 102-108 cm' },
    XL: { chest: 110.5, waist: 95, hips: 111.5, label: 'Chest 107-114 cm, Waist 92-98 cm, Hips 108-115 cm' },
    XXL: { chest: 118, waist: 102, hips: 118, label: 'Chest 114-122 cm, Waist 98-106 cm, Hips 114-122 cm' },
  },
  'Champion (Men)': {
    XS: { chest: 86.5, waist: 71, hips: 88.5, label: 'Chest 84-89 cm, Waist 68-74 cm, Hips 86-91 cm' },
    S: { chest: 93, waist: 77.5, hips: 94.5, label: 'Chest 89-97 cm, Waist 74-81 cm, Hips 91-98 cm' },
    M: { chest: 101.5, waist: 85, hips: 101.5, label: 'Chest 97-106 cm, Waist 81-89 cm, Hips 98-105 cm' },
    L: { chest: 110, waist: 93.5, hips: 109, label: 'Chest 106-114 cm, Waist 89-98 cm, Hips 105-113 cm' },
    XL: { chest: 119.5, waist: 103, hips: 117, label: 'Chest 114-125 cm, Waist 98-108 cm, Hips 113-121 cm' },
    XXL: { chest: 129, waist: 112.5, hips: 125, label: 'Chest 125-133 cm, Waist 108-117 cm, Hips 121-129 cm' },
  },
  'Champion (Women)': {
    XS: { chest: 81.5, waist: 63.5, hips: 89, label: 'Bust 79-84 cm, Waist 61-66 cm, Hips 86-92 cm' },
    S: { chest: 87.5, waist: 69.5, hips: 95, label: 'Bust 85-90 cm, Waist 67-72 cm, Hips 92-98 cm' },
    M: { chest: 94, waist: 76, hips: 101.5, label: 'Bust 91-97 cm, Waist 73-79 cm, Hips 98-105 cm' },
    L: { chest: 101.5, waist: 84, hips: 109, label: 'Bust 98-105 cm, Waist 80-88 cm, Hips 105-113 cm' },
    XL: { chest: 110.5, waist: 93, hips: 117.5, label: 'Bust 106-115 cm, Waist 89-97 cm, Hips 113-122 cm' },
  },
  'Motel Rocks (Women)': {
    XXS: { chest: 78, waist: 60, hips: 86, label: 'UK 4 · Bust 76-80 cm, Waist 58-62 cm, Hips 84-88 cm' },
    XS: { chest: 81.5, waist: 63.5, hips: 89.5, label: 'UK 6 · Bust 79-84 cm, Waist 61-66 cm, Hips 87-92 cm' },
    S: { chest: 86, waist: 68, hips: 94, label: 'UK 8 · Bust 84-88 cm, Waist 66-70 cm, Hips 92-96 cm' },
    M: { chest: 91, waist: 73, hips: 99, label: 'UK 10 · Bust 89-93 cm, Waist 71-75 cm, Hips 97-101 cm' },
    L: { chest: 97, waist: 79, hips: 105, label: 'UK 12-14 · Bust 94-100 cm, Waist 76-82 cm, Hips 102-108 cm' },
    XL: { chest: 103.5, waist: 85.5, hips: 111.5, label: 'UK 16 · Bust 101-106 cm, Waist 83-88 cm, Hips 109-114 cm' },
  },
  'Lioness (Women)': {
    XXS: { chest: 77.5, waist: 59.5, hips: 85.5, label: 'AU 4 · Bust 75-80 cm, Waist 57-62 cm, Hips 83-88 cm' },
    XS: { chest: 81.5, waist: 63.5, hips: 89.5, label: 'AU 6 · Bust 79-84 cm, Waist 61-66 cm, Hips 87-92 cm' },
    S: { chest: 86, waist: 68, hips: 94, label: 'AU 8 · Bust 84-88 cm, Waist 66-70 cm, Hips 92-96 cm' },
    M: { chest: 91, waist: 73, hips: 99, label: 'AU 10 · Bust 89-93 cm, Waist 71-75 cm, Hips 97-101 cm' },
    L: { chest: 96.5, waist: 78.5, hips: 104.5, label: 'AU 12 · Bust 94-99 cm, Waist 76-81 cm, Hips 102-107 cm' },
    XL: { chest: 102.5, waist: 84.5, hips: 110.5, label: 'AU 14 · Bust 100-105 cm, Waist 82-87 cm, Hips 108-113 cm' },
  },
};

export function clampCm(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.round(Math.min(max, Math.max(min, value)) * 10) / 10;
}

/**
 * Computes Ramanujan's high-accuracy ellipse perimeter from frontal body width (2a)
 * and sagittal depth-to-width ratio (b/a).
 */
export function ramanujanEllipsePerimeter(
  frontalWidthCm: number,
  depthToWidthRatio: number
): number {
  const a = frontalWidthCm / 2;
  const clampedRatio = Math.min(0.92, Math.max(0.55, depthToWidthRatio));
  const b = a * clampedRatio;
  const perimeter = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
  return Math.round(perimeter * 10) / 10;
}

/**
 * Computes Ramanujan's ellipse perimeter directly from measured frontal width (2a)
 * and side-profile sagittal depth (2b), optionally scaled by an empirical soft-tissue
 * measuring-tape compression factor (e.g. 0.98–0.985).
 */
export function ramanujanEllipseFromAxes(
  frontalWidthCm: number,
  sagittalDepthCm: number,
  tapeCompressionFactor = 1.0
): number {
  const a = frontalWidthCm / 2;
  const b = sagittalDepthCm / 2;
  const perimeter =
    Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b))) * tapeCompressionFactor;
  return Math.round(perimeter * 10) / 10;
}

/**
 * Multi-ethnic global BMI + stature circumference prior (calibrated across slim/lean Asian &
 * global frames as well as average/broad Western builds—eliminating US-only upward bias).
 */
export function computeBmiVolumePrior(
  heightCm: number,
  weightKg: number,
  department: 'Women' | 'Men' | 'Unisex',
  somatotype?: FrameSomatotype
): { chest: number; waist: number; hips: number } {
  const heightM = Math.max(1.2, heightCm / 100);
  // 3D cylinder geometry: mass W scales with height * circumference^2, so circumference scales with sqrt(W / H).
  // Unlike BMI alone (W / H^2), sqrt(W / H) preserves true skeletal frame scaling on tall/heavy builds (e.g. 200 cm / 120 kg).
  const rho = Math.sqrt(Math.max(10, weightKg) / heightM);

  const menChest = 16.9 * rho - 11.8;
  const menWaist = 16.2 * rho - 21.3;
  const menHips = 16.3 * rho - 13.4;

  const womenChest = 14.8 * rho - 1.5;
  const womenWaist = 14.6 * rho - 18.0;
  const womenHips = 15.6 * rho + 3.2;

  let chest: number;
  let waist: number;
  let hips: number;

  if (department === 'Men') {
    chest = menChest;
    waist = menWaist;
    hips = menHips;
  } else if (department === 'Women') {
    chest = womenChest;
    waist = womenWaist;
    hips = womenHips;
  } else {
    // Smooth unisex blend that naturally transitions toward broader frames at taller statures
    const menWeight = Math.min(1, Math.max(0.5, 0.5 + (heightCm - 175) * 0.025));
    chest = menChest * menWeight + womenChest * (1 - menWeight);
    waist = menWaist * menWeight + womenWaist * (1 - menWeight);
    hips = menHips * menWeight + womenHips * (1 - menWeight);
  }

  // Somatotype refinement preserves individual silhouette while respecting mass conservation
  if (somatotype === 'athletic_taper') {
    chest += 2.0;
    waist -= 2.0;
    hips -= 0.5;
  } else if (somatotype === 'broad_muscular') {
    chest += 3.2;
    waist -= 0.8;
  } else if (somatotype === 'lean_slim') {
    chest -= 1.0;
    hips -= 1.5;
  } else if (somatotype === 'curvy_full') {
    chest += 1.5;
    waist -= 1.5;
    hips += 2.5;
  }

  return {
    chest: clampCm(chest, 66, 165),
    waist: clampCm(waist, 52, 155),
    hips: clampCm(hips, 74, 175),
  };
}

function resolveSizeInTable(
  table: Record<string, BrandAnchorSpec>,
  sizeRaw: string
): BrandAnchorSpec | null {
  const trimmed = sizeRaw.trim().toUpperCase();
  if (table[trimmed]) return table[trimmed];

  // Try leading token while preserving slashes (e.g. "S/M (EU 38)" -> "S/M", "XS (AU 8)" -> "XS")
  const leadingToken = trimmed.split(/\s+/)[0].replace(/[^A-Z0-9/]/g, '');
  if (leadingToken && table[leadingToken]) return table[leadingToken];

  // Try parenthesized alpha size (e.g. "US 6 (S/M)" -> "S/M", "US 4 (S)" -> "S")
  const parenMatch = trimmed.match(/\(([^)]+)\)/);
  if (parenMatch) {
    const inside = parenMatch[1].trim();
    if (table[inside]) return table[inside];
    const insideClean = inside.replace(/[^A-Z0-9/]/g, '');
    if (insideClean && table[insideClean]) return table[insideClean];
  }

  // Fallback: match against spec label prefix (e.g. "US 6", "EU 38", "W28", "AU 8")
  for (const spec of Object.values(table)) {
    const labelUpper = spec.label.toUpperCase();
    const labelPrefix = labelUpper.split('·')[0].trim();
    if (labelPrefix && (trimmed === labelPrefix || trimmed.startsWith(`${labelPrefix} `))) {
      return spec;
    }
  }

  return null;
}

function lookupSpec(
  brandRaw: string,
  sizeRaw: string,
  preferredDepartment?: string
): BrandAnchorSpec | null {
  const exactTable = BRAND_CALIBRATION_SPECS[brandRaw];
  if (exactTable) {
    return resolveSizeInTable(exactTable, sizeRaw);
  }

  const lower = brandRaw.toLowerCase();
  const candidates = Object.keys(BRAND_CALIBRATION_SPECS).filter((k) =>
    k.toLowerCase().startsWith(lower)
  );
  if (candidates.length === 0) return null;

  const deptKey =
    preferredDepartment && preferredDepartment !== 'Auto'
      ? candidates.find((k) => k.toLowerCase().includes(`(${preferredDepartment.toLowerCase()})`))
      : undefined;
  const chosenKey = deptKey ?? candidates[0];
  return resolveSizeInTable(BRAND_CALIBRATION_SPECS[chosenKey], sizeRaw);
}

/**
 * Triangulates 1 or more brand size anchors and past try-on feedback into
 * both structured numerical consensus targets (chest/waist/hips in cm) and
 * clean prompt lines for Gemini.
 */
export function triangulateBrandAnchors(
  singleRef?: KnownBrandInput,
  multiRefs?: unknown,
  feedbackHistory?: unknown,
  preferredDepartment?: string
): EmpiricalAnchorSummary {
  const lines: string[] = [];
  const seen = new Set<string>();
  const chestSamples: number[] = [];
  const waistSamples: number[] = [];
  const hipSamples: number[] = [];
  let nonLooseAnchorCount = 0;

  const pushRef = (
    brandRaw: unknown,
    sizeRaw: unknown,
    feelRaw?: unknown,
    categoryNote?: string,
    garmentTypeRaw?: unknown,
    garmentCutRaw?: unknown
  ) => {
    const brand = typeof brandRaw === 'string' ? brandRaw.trim() : '';
    const size = typeof sizeRaw === 'string' ? sizeRaw.trim().toUpperCase() : '';
    if (!brand || !size) return;

    const feel =
      typeof feelRaw === 'string' && ALLOWED_FIT_FEELS.has(feelRaw) ? feelRaw : 'perfect';
    const garmentType: BrandAnchorGarmentType | undefined =
      typeof garmentTypeRaw === 'string' &&
      ALLOWED_GARMENT_TYPES.has(garmentTypeRaw as BrandAnchorGarmentType)
        ? (garmentTypeRaw as BrandAnchorGarmentType)
        : undefined;
    const garmentCut: BrandAnchorCut =
      typeof garmentCutRaw === 'string' &&
      ALLOWED_GARMENT_CUTS.has(garmentCutRaw as BrandAnchorCut)
        ? (garmentCutRaw as BrandAnchorCut)
        : 'regular';

    const key = `${brand}|${size}|${feel}|${categoryNote ?? ''}|${garmentType ?? ''}|${garmentCut}`;
    if (seen.has(key)) return;
    seen.add(key);

    if (garmentCut !== 'relaxed_oversized') {
      nonLooseAnchorCount += 1;
    }

    const spec = lookupSpec(brand, size, preferredDepartment);
    const feelShift = feel === 'too_tight' ? 3.0 : feel === 'too_loose' ? -3.0 : 0;
    const cutShift = garmentCut === 'slim' ? -2.0 : garmentCut === 'relaxed_oversized' ? 2.0 : 0;
    const totalShift = feelShift + cutShift;

    const isUpperOnly =
      garmentType === 'top' || categoryNote === 'Tops' || categoryNote === 'Outerwear';
    const isLowerOnly =
      garmentType === 'bottom' ||
      categoryNote === 'Trousers' ||
      categoryNote === 'Shorts' ||
      categoryNote === 'Skirts';

    if (spec) {
      if (spec.chest !== undefined && !isLowerOnly) {
        chestSamples.push(spec.chest + totalShift);
      }
      if (spec.waist !== undefined && !isUpperOnly) {
        waistSamples.push(spec.waist + totalShift);
      }
      if (spec.hips !== undefined && !isUpperOnly) {
        hipSamples.push(spec.hips + totalShift);
      }
    }

    const feelDesc =
      feel === 'too_tight'
        ? 'felt TOO TIGHT (true body sits ~3 cm above chart midpoint)'
        : feel === 'too_loose'
          ? 'felt TOO LOOSE (true body sits ~3 cm below chart midpoint)'
          : 'fit PERFECTLY (true body sits inside audited chart range)';

    const typeLabel =
      garmentType === 'top'
        ? 'Top / T-shirt'
        : garmentType === 'bottom'
          ? 'Pants / Bottoms'
          : garmentType === 'dress'
            ? 'Dress / One-piece'
            : categoryNote ?? '';
    const cutLabel =
      garmentCut === 'slim'
        ? 'Slim cut'
        : garmentCut === 'relaxed_oversized'
          ? 'Relaxed/Oversized cut — treat as softer reference'
          : 'Regular cut';
    const tagParts = [typeLabel, cutLabel].filter(Boolean).join(' · ');
    const catTag = tagParts ? ` [${tagParts}]` : '';
    const specText = spec ? ` | Official chart: ${spec.label}` : '';
    lines.push(`• ${brand} size ${size}${catTag}: ${feelDesc}${specText}`);
  };

  if (Array.isArray(multiRefs)) {
    for (const item of multiRefs.slice(0, 4)) {
      if (item && typeof item === 'object') {
        const ref = item as KnownBrandInput;
        pushRef(ref.brand, ref.size, ref.fitFeel, undefined, ref.garmentType, ref.garmentCut);
      }
    }
  }

  if (singleRef && typeof singleRef === 'object') {
    pushRef(
      singleRef.brand,
      singleRef.size,
      singleRef.fitFeel,
      undefined,
      singleRef.garmentType,
      singleRef.garmentCut
    );
  }

  if (Array.isArray(feedbackHistory)) {
    for (const item of feedbackHistory.slice(0, 6)) {
      if (item && typeof item === 'object') {
        const fb = item as FitFeedbackInput;
        const cat = typeof fb.category === 'string' ? fb.category.trim() : undefined;
        pushRef(fb.brand_name, fb.size_label, fb.outcome, cat);
      }
    }
  }

  const avg = (arr: number[]) =>
    arr.length > 0
      ? Math.round((arr.reduce((sum, x) => sum + x, 0) / arr.length) * 10) / 10
      : null;

  return {
    lines,
    anchorCount: lines.length,
    hasLooseCutOnly: lines.length > 0 && nonLooseAnchorCount === 0,
    consensus: {
      chest: avg(chestSamples),
      waist: avg(waistSamples),
      hips: avg(hipSamples),
    },
  };
}

/**
 * Deterministic Bayesian & Photogrammetric Post-Processor v2:
 * Reconciles Gemini's raw vision output with:
 * 1. Explicit Ramanujan elliptical perimeter from extracted frontal widths + depth ratios
 * 2. Continuous multi-ethnic BMI + stature + somatotype volume physics (chest, waist & hips)
 * 3. Optional trouser/jeans waist inch anchor (W24–W44)
 * 4. Continuous empirical brand-anchor & try-on history Bayesian fusion
 * 5. Anatomical invariants & honest uncertainty scaling
 */
export function calibrateVisionEstimate(
  parsed: RawVisionEstimate,
  opts: {
    imagesCount: number;
    heightCm: number | null;
    weightKg: number | null;
    trouserWaistInches?: number | null;
    userBuild?: FrameSomatotype | null;
    department: string;
    preference: string;
    anchors: EmpiricalAnchorSummary;
  }
): CalibratedScanOutput {
  const {
    imagesCount,
    heightCm: rawHeightAnchor,
    weightKg,
    trouserWaistInches = null,
    userBuild = null,
    department,
    preference,
    anchors,
  } = opts;

  const detectedDepartment: 'Women' | 'Men' | 'Unisex' =
    department === 'Men' || department === 'Women' || department === 'Unisex'
      ? department
      : parsed.detected_department === 'Men' ||
          parsed.detected_department === 'Women' ||
          parsed.detected_department === 'Unisex'
        ? parsed.detected_department
        : 'Unisex';

  const aiHeight = Number(parsed.estimated_height_cm);
  const heightCm =
    rawHeightAnchor !== null && Number.isFinite(rawHeightAnchor) && rawHeightAnchor >= 120 && rawHeightAnchor <= 230
      ? rawHeightAnchor
      : Number.isFinite(aiHeight) && aiHeight >= 120 && aiHeight <= 230
        ? Math.round(aiHeight)
        : detectedDepartment === 'Women'
          ? 162
          : 174;

  const somatotype: FrameSomatotype | undefined = userBuild ?? parsed.frame_somatotype;

  let chest = clampCm(Number(parsed.chest_cm ?? (detectedDepartment === 'Men' ? 90 : 84)), 66, 155);
  let waist = clampCm(Number(parsed.waist_cm ?? (detectedDepartment === 'Men' ? 76 : 67)), 52, 145);
  let hips = clampCm(Number(parsed.hips_cm ?? (detectedDepartment === 'Men' ? 86 : 91)), 74, 165);

  // True ankle-bone trouser inseam ratio (~44.5% male / ~44% female barefoot height)
  const expectedInseam =
    Math.round(heightCm * (detectedDepartment === 'Men' ? 0.445 : 0.44) * 10) / 10;
  let inseam = clampCm(
    Number(parsed.inseam_cm ?? expectedInseam),
    Math.max(55, heightCm * 0.38),
    Math.min(102, heightCm * 0.51)
  );
  const shoulder = clampCm(
    Number(
      parsed.shoulder_width_cm ??
        (detectedDepartment === 'Men' ? heightCm * 0.244 : heightCm * 0.228)
    ),
    32,
    60
  );

  const extraAdaptations: string[] = [];

  // 0. Close-range wide-angle / mirror-selfie lens barrel perspective correction (-2% frontal width)
  const distClass = parsed.camera_distance_class;
  const hasWideAngleDistortion =
    distClass === 'close_wide_angle' || distClass === 'mirror_selfie';
  const perspectiveFactor = hasWideAngleDistortion ? 0.98 : 1.0;
  if (hasWideAngleDistortion) {
    extraAdaptations.push('Wide-angle lens perspective corrected');
  }

  // Empirical snug soft-tissue tape-measure compression factors vs uncompressed optical silhouette
  const CHEST_TAPE_FACTOR = 0.985;
  const WAIST_TAPE_FACTOR = 0.98;
  const HIP_TAPE_FACTOR = 0.985;

  // 1. Photogrammetric Ramanujan Ellipse Verification (direct 2-axis when side photo is present)
  const widths = parsed.estimated_frontal_widths_cm;
  const sideDepths = parsed.estimated_side_depths_cm;
  const ratios = parsed.depth_to_width_ratios;
  let geoChestRef: number | null = null;

  if (widths) {
    const cw = Number(widths.chest_width_cm) * perspectiveFactor;
    const ww = Number(widths.waist_width_cm) * perspectiveFactor;
    const hw = Number(widths.hip_width_cm) * perspectiveFactor;

    const cd = imagesCount >= 2 ? Number(sideDepths?.chest_depth_cm) : NaN;
    const wd = imagesCount >= 2 ? Number(sideDepths?.waist_depth_cm) : NaN;
    const hd = imagesCount >= 2 ? Number(sideDepths?.hip_depth_cm) : NaN;

    const cr = Number(ratios?.chest_ratio);
    const wr = Number(ratios?.waist_ratio);
    const hr = Number(ratios?.hip_ratio);

    // Reject impossible depth ratios (e.g. > 1.05 or <= 0.4) instead of clamping a hallucinated outlier into maxDepth
    const defaultRatio =
      somatotype === 'lean_slim'
        ? 0.63
        : somatotype === 'broad_muscular' || somatotype === 'curvy_full'
          ? 0.76
          : 0.71;
    const maxDepth = somatotype === 'lean_slim' ? 0.65 : 0.86;
    const minDepth = somatotype === 'broad_muscular' || somatotype === 'curvy_full' ? 0.7 : 0.56;
    const isValidRatio = (r: number) => Number.isFinite(r) && r >= 0.4 && r <= 1.05;
    const clampRatio = (r: number) =>
      Math.min(maxDepth, Math.max(minDepth, isValidRatio(r) ? r : defaultRatio));

    let usedDirectSide = false;
    let usedRamanujan = false;

    if (Number.isFinite(cw) && cw >= 22 && cw <= 55) {
      if (Number.isFinite(cd) && cd >= 14 && cd <= 42) {
        const geoChest = ramanujanEllipseFromAxes(cw, cd, CHEST_TAPE_FACTOR);
        geoChestRef = geoChest;
        chest = clampCm(chest * 0.3 + geoChest * 0.7, 66, 155);
        usedDirectSide = true;
      } else if (isValidRatio(cr)) {
        const geoChest =
          Math.round(ramanujanEllipsePerimeter(cw, clampRatio(cr)) * CHEST_TAPE_FACTOR * 10) / 10;
        geoChestRef = geoChest;
        chest = clampCm(chest * 0.4 + geoChest * 0.6, 66, 155);
        usedRamanujan = true;
      }
    }

    if (Number.isFinite(ww) && ww >= 18 && ww <= 52) {
      if (Number.isFinite(wd) && wd >= 12 && wd <= 40) {
        const geoWaist = ramanujanEllipseFromAxes(ww, wd, WAIST_TAPE_FACTOR);
        waist = clampCm(waist * 0.3 + geoWaist * 0.7, 52, 145);
        usedDirectSide = true;
      } else if (isValidRatio(wr)) {
        const geoWaist =
          Math.round(ramanujanEllipsePerimeter(ww, clampRatio(wr)) * WAIST_TAPE_FACTOR * 10) / 10;
        waist = clampCm(waist * 0.4 + geoWaist * 0.6, 52, 145);
        usedRamanujan = true;
      }
    }

    if (Number.isFinite(hw) && hw >= 24 && hw <= 58) {
      if (Number.isFinite(hd) && hd >= 14 && hd <= 44) {
        const geoHips = ramanujanEllipseFromAxes(hw, hd, HIP_TAPE_FACTOR);
        hips = clampCm(hips * 0.3 + geoHips * 0.7, 74, 165);
        usedDirectSide = true;
      } else if (isValidRatio(hr)) {
        const geoHips =
          Math.round(ramanujanEllipsePerimeter(hw, clampRatio(hr)) * HIP_TAPE_FACTOR * 10) / 10;
        hips = clampCm(hips * 0.4 + geoHips * 0.6, 74, 165);
        usedRamanujan = true;
      }
    }

    if (usedDirectSide) {
      extraAdaptations.push('Direct front+side Ramanujan 3D ellipse applied');
    } else if (usedRamanujan) {
      extraAdaptations.push('Ramanujan 3D ellipse geometry applied');
    }
  } else if (hasWideAngleDistortion) {
    chest = clampCm(chest * 0.985, 66, 155);
    waist = clampCm(waist * 0.985, 52, 145);
    hips = clampCm(hips * 0.985, 74, 165);
  }

  // 1b. Residual arm/pocket optical-drape trim (counters 2D shirt & pocket flare on single front photos)
  const bulkClass = parsed.clothing_bulk_class;
  const rawChestExceedsGeo =
    geoChestRef !== null &&
    Number.isFinite(Number(parsed.chest_cm)) &&
    Number(parsed.chest_cm) > geoChestRef + 1.5;
  if (
    imagesCount === 1 &&
    (bulkClass === 'loose_or_oversized' ||
      bulkClass === 'heavy_outerwear' ||
      (bulkClass === 'regular_drape' && (geoChestRef === null || rawChestExceedsGeo)))
  ) {
    const chestTrim =
      bulkClass === 'heavy_outerwear' ? 2.5 : bulkClass === 'loose_or_oversized' ? 2.0 : 1.2;
    const hipTrim =
      bulkClass === 'heavy_outerwear' ? 2.5 : bulkClass === 'loose_or_oversized' ? 2.2 : 1.5;
    chest = clampCm(chest - chestTrim, 66, 155);
    hips = clampCm(hips - hipTrim, 74, 165);
  }

  // 2. Continuous Multi-Ethnic BMI + Stature Volume Fusion (chest, waist & hips)
  if (weightKg && weightKg > 0) {
    const bmiPrior = computeBmiVolumePrior(heightCm, weightKg, detectedDepartment, somatotype);
    // Single front photo lacks direct depth view, so mass conservation carries 58% weight
    // (especially effective against clothing drape & arm-bleed inflation); multi-angle carries 35%.
    const priorWeight = imagesCount >= 2 ? 0.35 : 0.58;
    const visionWeight = 1 - priorWeight;

    chest = clampCm(chest * visionWeight + bmiPrior.chest * priorWeight, 66, 155);
    waist = clampCm(waist * visionWeight + bmiPrior.waist * priorWeight, 52, 145);
    hips = clampCm(hips * visionWeight + bmiPrior.hips * priorWeight, 74, 165);
    extraAdaptations.push(`Calibrated to ${weightKg} kg BMI volume physics`);
  } else if (userBuild === 'lean_slim') {
    // Even without weight, explicit lean/slim build trim counters 2D clothing inflation
    chest = clampCm(chest - 2.0, 66, 155);
    hips = clampCm(hips - 2.5, 74, 165);
    extraAdaptations.push('Slim-frame ellipse profile applied');
  }

  // 3. Trouser / Jeans Waist Inch Anchor (high-precision real-world anchor)
  if (
    trouserWaistInches !== null &&
    Number.isFinite(trouserWaistInches) &&
    trouserWaistInches >= 22 &&
    trouserWaistInches <= 46
  ) {
    // Men's trouser/jeans tags typically carry ~1.4 cm vanity ease; women's waist tags run closer to true waist (~0.5 cm)
    const vanityEaseCm = detectedDepartment === 'Women' ? 0.5 : 1.4;
    const waistFromTag = Math.round((trouserWaistInches * 2.54 + vanityEaseCm) * 10) / 10;
    waist = clampCm(waist * 0.3 + waistFromTag * 0.7, 52, 145);
    extraAdaptations.push(`Anchored to W${trouserWaistInches} trouser waist`);
  }

  // 4. Empirical Brand Triangulation Bayesian Fusion (softer weight for relaxed/oversized cuts)
  const brandWeight = anchors.hasLooseCutOnly ? 0.25 : anchors.anchorCount >= 2 ? 0.55 : 0.45;
  const currentWeight = 1 - brandWeight;
  if (anchors.consensus.chest !== null) {
    chest = clampCm(chest * currentWeight + anchors.consensus.chest * brandWeight, 66, 155);
    extraAdaptations.push('Fused with audited brand chest anchor');
  }
  if (anchors.consensus.waist !== null) {
    waist = clampCm(waist * currentWeight + anchors.consensus.waist * brandWeight, 52, 145);
  }
  if (anchors.consensus.hips !== null) {
    hips = clampCm(hips * currentWeight + anchors.consensus.hips * brandWeight, 74, 165);
  }

  // 5. Male Pelvic-to-Waist Pocket-Flare Stabilizer
  // Trouser pockets & pant drape frequently inflate 2D male hip reads by +4–7 cm above true pelvis.
  // Anatomically, lean/average male hips sit ~7.5–10.5 cm above natural waist (unlike female pelvic flare).
  if (detectedDepartment === 'Men' && anchors.consensus.hips === null) {
    const bmi = weightKg && heightCm > 0 ? weightKg / Math.pow(heightCm / 100, 2) : null;
    const isLeanMale = somatotype === 'lean_slim' || (bmi !== null && bmi < 21.2);
    const expectedHipOffset = isLeanMale ? 8.0 : 10.5;
    const expectedMaleHips = waist + expectedHipOffset;
    if (hips > expectedMaleHips + 2.5) {
      hips = clampCm(hips * 0.35 + expectedMaleHips * 0.65, 74, 165);
      extraAdaptations.push('Pocket-flare hip stabilization applied');
    }
  }

  // 6. Anatomical invariants (prevents impossible inversions without inflating slim male hips)
  if (hips < waist + 2) {
    hips = clampCm(waist + 4, 74, 165);
  }
  inseam = clampCm(inseam, 55, 102);

  // 6. Preference-calibrated flat-lay top width
  const easeByPref: Record<string, number> = {
    fitted: 2.5,
    regular: 5.0,
    relaxed: 7.5,
    oversized: 10.0,
  };
  const idealFlat = chest / 2 + (easeByPref[preference] ?? 5.0);
  const rawFlat = Number(parsed.recommended_flat_width_cm);
  const flatWidth =
    Number.isFinite(rawFlat) && Math.abs(rawFlat - idealFlat) <= 4
      ? clampCm(rawFlat, 34, 85)
      : clampCm(idealFlat, 34, 85);

  const validBulk: ClothingBulkClass =
    parsed.clothing_bulk_class === 'compression_or_athletic' ||
    parsed.clothing_bulk_class === 'fitted_everyday' ||
    parsed.clothing_bulk_class === 'regular_drape' ||
    parsed.clothing_bulk_class === 'loose_or_oversized' ||
    parsed.clothing_bulk_class === 'heavy_outerwear'
      ? parsed.clothing_bulk_class
      : 'regular_drape';

  const hasStrongCalibration = Boolean(weightKg) || Boolean(trouserWaistInches) || anchors.anchorCount > 0;
  let baseUncertainty = Number(parsed.uncertainty_cm);
  if (!Number.isFinite(baseUncertainty)) {
    baseUncertainty = imagesCount >= 2 ? 1.8 : hasStrongCalibration ? 2.2 : 3.5;
  }
  // Honest uncertainty: single photo with NO weight/jeans/brand anchor inherently has higher depth error
  if (imagesCount === 1 && !hasStrongCalibration && baseUncertainty < 3.2) {
    baseUncertainty = 3.5;
  }
  if (validBulk === 'heavy_outerwear') {
    baseUncertainty = Math.max(baseUncertainty, 3.8);
  }
  if (imagesCount >= 2 && hasStrongCalibration && validBulk !== 'heavy_outerwear') {
    baseUncertainty = Math.min(baseUncertainty, 1.5);
  }
  const uncertainty = clampCm(baseUncertainty, 1.1, 5.5);

  const confidence: 'high' | 'medium' | 'low' =
    validBulk === 'heavy_outerwear' && !hasStrongCalibration
      ? 'low'
      : imagesCount === 1 && !hasStrongCalibration
        ? 'medium'
        : parsed.confidence_level === 'high' ||
            parsed.confidence_level === 'medium' ||
            parsed.confidence_level === 'low'
          ? parsed.confidence_level
          : imagesCount >= 2 || hasStrongCalibration
            ? 'high'
            : 'medium';

  const canImprove =
    typeof parsed.can_improve_with_more_photos === 'boolean'
      ? parsed.can_improve_with_more_photos
      : imagesCount < 2;

  const modelAdaptations = Array.isArray(parsed.adaptations_applied)
    ? parsed.adaptations_applied
        .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
        .map((a) => a.trim())
    : [];

  const mergedAdaptations = Array.from(new Set([...modelAdaptations, ...extraAdaptations])).slice(
    0,
    5
  );

  if (mergedAdaptations.length === 0) {
    mergedAdaptations.push(`Scaled to ${heightCm} cm height anchor`);
    if (weightKg) mergedAdaptations.push(`BMI volume cross-checked (${weightKg} kg)`);
    if (trouserWaistInches) mergedAdaptations.push(`Anchored to W${trouserWaistInches} pants waist`);
    if (anchors.anchorCount > 0) {
      mergedAdaptations.push(
        `Anchored to ${anchors.anchorCount} audited brand reference${anchors.anchorCount > 1 ? 's' : ''}`
      );
    }
    if (imagesCount >= 2) mergedAdaptations.push('Multi-angle 3D elliptical depth math');
  }

  return {
    photo_usable: Boolean(parsed.photo_usable),
    detected_department: detectedDepartment,
    photos_analyzed: imagesCount,
    quality_feedback:
      typeof parsed.quality_feedback === 'string' && parsed.quality_feedback.trim()
        ? parsed.quality_feedback.trim()
        : 'Analyzed from your photo and calibrated metric anchors.',
    estimated_height_cm: Number.isFinite(Number(parsed.estimated_height_cm)) ? Number(parsed.estimated_height_cm) : heightCm,
    chest_cm: chest,
    waist_cm: waist,
    hips_cm: hips,
    inseam_cm: inseam,
    shoulder_width_cm: shoulder,
    recommended_flat_width_cm: flatWidth,
    confidence_level: confidence,
    uncertainty_cm: uncertainty,
    can_improve_with_more_photos: canImprove && imagesCount < 3,
    recommended_next_angle:
      typeof parsed.recommended_next_angle === 'string' && parsed.recommended_next_angle.trim()
        ? parsed.recommended_next_angle.trim()
        : imagesCount < 2
          ? 'Add a side-profile photo so APTUM AI can measure torso & hip depth directly.'
          : 'Multi-angle calibration complete.',
    calibration_notes:
      typeof parsed.calibration_notes === 'string' && parsed.calibration_notes.trim()
        ? parsed.calibration_notes.trim()
        : `Calibrated to ${heightCm} cm${weightKg ? ` / ${weightKg} kg` : ''} across ${imagesCount} photo${imagesCount > 1 ? 's' : ''}.`,
    detected_build:
      typeof parsed.detected_build === 'string' && parsed.detected_build.trim()
        ? parsed.detected_build.trim()
        : 'Balanced proportions',
    clothing_bulk_class: validBulk,
    adaptations_applied: mergedAdaptations,
    frame_summary:
      typeof parsed.frame_summary === 'string' && parsed.frame_summary.trim()
        ? parsed.frame_summary.trim()
        : `${
            typeof parsed.detected_build === 'string' && parsed.detected_build.trim()
              ? parsed.detected_build.trim()
              : 'Balanced'
          } proportions (${detectedDepartment === 'Men' ? 'chest' : 'bust'} ${chest} cm, waist ${waist} cm, hips ${hips} cm) calibrated to your ${preference} fit preference.`,
    fit_tips:
      Array.isArray(parsed.fit_tips) && parsed.fit_tips.length > 0
        ? parsed.fit_tips
            .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
            .slice(0, 4)
        : [
            `Target ~${flatWidth} cm flat half-chest width on shirts and tees for a ${preference} drape.`,
            `Size ${detectedDepartment === 'Men' ? 'trousers and jeans' : 'bottoms and skirts'} to your ${waist} cm natural waist and ${hips} cm hip line.`,
            'When sitting between two sizes on rigid cotton or denim, size up for comfort.',
          ],
    style_advice: resolveStyleAdvice(
      parsed.style_advice,
      somatotype ?? 'balanced_average',
      detectedDepartment,
      heightCm
    ),
  };
}

export function buildFrameStyleAdvice(
  somatotype: FrameSomatotype,
  department: 'Women' | 'Men' | 'Unisex',
  heightCm: number
): FrameStyleAdvice {
  const isPetite = department === 'Women' ? heightCm <= 160 : heightCm <= 169;

  if (somatotype === 'lean_slim') {
    if (department === 'Women') {
      return {
        best_top_cuts: ['Fitted', 'Regular', 'Cropped Boxy'],
        top_advice: isPetite
          ? 'Cropped regular tees, ribbed fitted tanks, and structured short jackets define your waist and lengthen your frame without swallowing it.'
          : 'Fitted ribbed knits, crisp regular shirts, and slightly boxy cropped tops add clean structure while highlighting your lean silhouette.',
        best_bottom_cuts: ['High-Rise Wide-Leg', 'Straight Leg'],
        bottom_advice:
          'High-rise straight jeans, pleated wide-leg trousers, and A-line skirts add balanced volume and clean vertical proportion.',
      };
    }
    return {
      best_top_cuts: ['Regular', 'Boxy Relaxed'],
      top_advice: isPetite
        ? 'Heavyweight regular-fit tees, cropped boxy overshirts, and structured polos add shoulder presence without excess torso length.'
        : 'Structured regular tees, heavyweight boxy shirts, and layered overshirts build clean shoulder width without looking baggy.',
      best_bottom_cuts: ['Straight Leg', 'Relaxed Tapered'],
      bottom_advice:
        'Mid-rise straight jeans, relaxed-tapered chinos, and pleated wide trousers add balanced leg volume—avoid skin-tight cuts.',
    };
  }

  if (somatotype === 'athletic_taper') {
    if (department === 'Women') {
      return {
        best_top_cuts: ['Fitted', 'Regular'],
        top_advice:
          'Contoured fitted tops, scoop/V-neck knits, and tailored regular shirts follow your natural shoulder-to-waist taper effortlessly.',
        best_bottom_cuts: ['Straight Leg', 'High-Rise Relaxed'],
        bottom_advice:
          'High-rise straight denim, wide-leg tailored pants, and relaxed cargo trousers balance athletic shoulders and frame the waist.',
      };
    }
    return {
      best_top_cuts: ['Fitted', 'Regular'],
      top_advice:
        'Clean regular or tailored fitted tees, knit polos, and structured jackets highlight your chest-to-waist V-taper without pulling across the shoulders.',
      best_bottom_cuts: ['Athletic Tapered', 'Straight Leg'],
      bottom_advice:
        'Athletic-tapered chinos and straight-leg jeans give thighs room to breathe while tapering neatly toward the ankle.',
    };
  }

  if (somatotype === 'curvy_full') {
    return {
      best_top_cuts: ['Fitted', 'Tailored Regular'],
      top_advice:
        'Wrap tops, V-neck fitted knits, and soft-draping regular blouses define the waist and skim smoothly over the bust without boxy bulk.',
      best_bottom_cuts: ['High-Rise Wide-Leg', 'Straight Leg'],
      bottom_advice:
        'High-waisted wide-leg trousers, stretch straight jeans, and bias-cut midi skirts cinch the natural waist and drape cleanly over hips.',
    };
  }

  if (somatotype === 'broad_muscular') {
    return {
      best_top_cuts: ['Regular', 'Relaxed'],
      top_advice:
        'Structured regular shirts, relaxed heavyweight tees, and open-collar overshirts give shoulders and chest clean room without clinging.',
      best_bottom_cuts: ['Straight Leg', 'Relaxed Straight'],
      bottom_advice:
        'Mid-rise straight or relaxed-straight trousers and jeans anchor a broader upper frame cleanly—avoid overly narrow ankles.',
    };
  }

  // balanced_average
  if (department === 'Women') {
    return {
      best_top_cuts: ['Fitted', 'Regular', 'Relaxed'],
      top_advice:
        'Your balanced proportions work across fitted basics, crisp regular button-ups, and French-tucked relaxed tops—anchor oversized pieces with a defined waist.',
      best_bottom_cuts: ['Straight Leg', 'Wide-Leg', 'Relaxed'],
      bottom_advice:
        'High-rise straight jeans, tailored wide-leg pants, and relaxed shorts pair effortlessly with both fitted and cropped tops.',
    };
  }
  return {
    best_top_cuts: ['Regular', 'Relaxed', 'Boxy'],
    top_advice:
      'Your balanced frame carries regular crew tees, relaxed shirts, and slightly boxy jackets equally well—keep hem lengths near mid-fly for sharp proportion.',
    best_bottom_cuts: ['Straight Leg', 'Relaxed Tapered', 'Wide-Leg'],
    bottom_advice:
      'Straight-leg jeans, relaxed chinos, and tapered trousers give clean everyday versatility across fitted or oversized tops.',
  };
}

function resolveStyleAdvice(
  incoming: Partial<FrameStyleAdvice> | undefined,
  somatotype: FrameSomatotype,
  department: 'Women' | 'Men' | 'Unisex',
  heightCm: number
): FrameStyleAdvice {
  const fallback = buildFrameStyleAdvice(somatotype, department, heightCm);
  if (!incoming || typeof incoming !== 'object') return fallback;

  const cleanList = (arr: unknown, fb: string[]) =>
    Array.isArray(arr)
      ? arr
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .map((x) => x.trim())
          .slice(0, 3)
      : fb;

  const topCuts = cleanList(incoming.best_top_cuts, fallback.best_top_cuts);
  const bottomCuts = cleanList(incoming.best_bottom_cuts, fallback.best_bottom_cuts);

  return {
    best_top_cuts: topCuts.length > 0 ? topCuts : fallback.best_top_cuts,
    top_advice:
      typeof incoming.top_advice === 'string' && incoming.top_advice.trim().length >= 12
        ? incoming.top_advice.trim()
        : fallback.top_advice,
    best_bottom_cuts: bottomCuts.length > 0 ? bottomCuts : fallback.best_bottom_cuts,
    bottom_advice:
      typeof incoming.bottom_advice === 'string' && incoming.bottom_advice.trim().length >= 12
        ? incoming.bottom_advice.trim()
        : fallback.bottom_advice,
  };
}

