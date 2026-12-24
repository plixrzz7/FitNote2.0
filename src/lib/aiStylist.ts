import {
  translateSizeAcrossBrands,
  type DynamicBrandOffsetState,
  type TranslatedBrandMatrix,
} from './brandCalibration.ts';
import {
  fitProfileToMeasurementLock,
  type MeasurementLock,
} from './seedFitBaselines.ts';
import {
  calculateBodyRatios,
  type BodyProportionRatios,
} from './silhouetteEngine.ts';
import type { FitProfile } from '../types/fitnote.ts';

export type StyleVibe =
  | 'minimalist'
  | 'streetwear'
  | 'smart-casual'
  | 'old-money'
  | 'athletic';

export type StyleOccasion = 'everyday' | 'date' | 'office' | 'event' | 'gym';

export interface StylePreferences {
  styleVibe: StyleVibe;
  occasion: StyleOccasion;
}

export interface StyleElevationPiece {
  name: string;
  category: 'top' | 'bottom' | 'outerwear';
  why: string;
  cutTag: string;
}

export interface StyleColorSwatch {
  name: string;
  hex: string;
  role: 'core' | 'accent' | 'neutral';
}

export interface StyleElevationResult {
  headline: string;
  bestPieces: StyleElevationPiece[];
  colorPalette: StyleColorSwatch[];
  elevateFormula: {
    title: string;
    top: string;
    bottom: string;
    layerOrShoe: string;
    stylingTip: string;
  };
  topSizes: TranslatedBrandMatrix;
  bottomSizes: TranslatedBrandMatrix;
  ratios: BodyProportionRatios;
  source: 'gemini_ai' | 'local_fallback';
  fallbackReason?: string;
}

const PALETTES_BY_VIBE: Record<StyleVibe, StyleColorSwatch[]> = {
  minimalist: [
    { name: 'Black', hex: '#18181b', role: 'core' },
    { name: 'Cream', hex: '#efe7d6', role: 'neutral' },
    { name: 'Charcoal', hex: '#3f4652', role: 'core' },
    { name: 'Navy', hex: '#1e3a5f', role: 'core' },
    { name: 'Stone', hex: '#d6d3cb', role: 'neutral' },
  ],
  streetwear: [
    { name: 'Black', hex: '#18181b', role: 'core' },
    { name: 'Olive', hex: '#4f5d42', role: 'core' },
    { name: 'Grey', hex: '#6b7280', role: 'neutral' },
    { name: 'White', hex: '#f4f4f2', role: 'neutral' },
    { name: 'Brown', hex: '#4b3629', role: 'accent' },
  ],
  'smart-casual': [
    { name: 'Navy', hex: '#1e3a5f', role: 'core' },
    { name: 'Cream', hex: '#efe7d6', role: 'neutral' },
    { name: 'Olive', hex: '#4f5d42', role: 'accent' },
    { name: 'Charcoal', hex: '#3f4652', role: 'core' },
    { name: 'Tan', hex: '#b58d63', role: 'neutral' },
  ],
  'old-money': [
    { name: 'Navy', hex: '#1e293b', role: 'core' },
    { name: 'Ivory', hex: '#f5f0e6', role: 'neutral' },
    { name: 'Camel', hex: '#b58d63', role: 'neutral' },
    { name: 'Brown', hex: '#3e2d24', role: 'core' },
    { name: 'Forest', hex: '#284237', role: 'accent' },
  ],
  athletic: [
    { name: 'Black', hex: '#18181b', role: 'core' },
    { name: 'Slate', hex: '#475569', role: 'core' },
    { name: 'White', hex: '#f4f4f2', role: 'neutral' },
    { name: 'Navy', hex: '#1e3a5f', role: 'core' },
    { name: 'Sage', hex: '#6b7f6e', role: 'accent' },
  ],
};

/**
 * Simple, plain-English style recommendation engine tailored to body ratios.
 * Used as an instant fallback if the AI Stylist endpoint is unavailable.
 */
export function buildLocalStyleElevation(
  lockOrProfile: MeasurementLock | FitProfile,
  prefs: StylePreferences,
  dynamicOffsets?: DynamicBrandOffsetState,
  fallbackReason?: string
): StyleElevationResult {
  const lock: MeasurementLock =
    'profile_id' in lockOrProfile ? fitProfileToMeasurementLock(lockOrProfile) : lockOrProfile;
  const ratios = calculateBodyRatios(lock);
  const topSizes = translateSizeAcrossBrands(lock, 'tops', dynamicOffsets);
  const bottomSizes = translateSizeAcrossBrands(lock, 'bottoms', dynamicOffsets);
  const isWomen = lock.department === 'Women';

  const colorPalette = PALETTES_BY_VIBE[prefs.styleVibe] ?? PALETTES_BY_VIBE.minimalist;

  let topName =
    ratios.torsoBalance === 'short_torso'
      ? 'Boxy Tee'
      : ratios.shoulderBalance === 'broad_taper'
        ? isWomen
          ? 'V-Neck Top'
          : 'Fitted Polo'
        : 'Classic Tee';

  let bottomName =
    ratios.lowerBalance === 'curvy_hip'
      ? 'Wide-Leg Pants'
      : ratios.lowerBalance === 'athletic_seat'
        ? 'Relaxed Chinos'
        : 'Straight Pants';

  let outerwearName =
    ratios.torsoBalance === 'short_torso'
      ? 'Cropped Jacket'
      : ratios.shoulderBalance === 'broad_taper'
        ? 'Soft Blazer'
        : 'Zip Jacket';

  let layerOrShoe = 'Clean Sneakers';
  let formulaTitle = 'Clean Everyday Outfit';

  if (prefs.styleVibe === 'streetwear') {
    formulaTitle = 'Relaxed Street Outfit';
    topName = ratios.torsoBalance === 'short_torso' ? 'Cropped Tee' : 'Oversized Tee';
    bottomName = ratios.lowerBalance === 'streamlined_leg' ? 'Baggy Jeans' : 'Cargo Pants';
    outerwearName = 'Cropped Work Jacket';
    layerOrShoe = 'Zip Hoodie + Chunky Sneakers';
  } else if (prefs.styleVibe === 'smart-casual') {
    formulaTitle = 'Smart Casual Outfit';
    topName = isWomen ? 'Button-Down Shirt' : 'Fitted Polo';
    bottomName = ratios.lowerBalance === 'curvy_hip' ? 'Wide-Leg Trousers' : 'Relaxed Chinos';
    outerwearName = 'Light Overshirt';
    layerOrShoe = 'Loafers or Clean Sneakers';
  } else if (prefs.styleVibe === 'old-money') {
    formulaTitle = 'Classic Tailored Outfit';
    topName = isWomen ? 'Crewneck Sweater' : 'Knit Polo';
    bottomName = 'Pleated Trousers';
    outerwearName = 'Tailored Jacket';
    layerOrShoe = 'Loafers + Simple Belt';
  } else if (prefs.styleVibe === 'athletic') {
    formulaTitle = 'Clean Sporty Outfit';
    topName = 'Fitted Tee';
    bottomName = 'Tapered Joggers';
    outerwearName = 'Track Jacket';
    layerOrShoe = 'Running Shoes';
  }

  if (prefs.occasion === 'office') {
    formulaTitle = 'Office Outfit';
    layerOrShoe = 'Light Blazer + Loafers';
  } else if (prefs.occasion === 'date') {
    formulaTitle = 'Evening Outfit';
    layerOrShoe = 'Cropped Jacket + Boots or Loafers';
  } else if (prefs.occasion === 'event') {
    formulaTitle = 'Event Outfit';
    layerOrShoe = 'Tailored Jacket + Dress Shoes';
  } else if (prefs.occasion === 'gym') {
    formulaTitle = 'Gym Outfit';
    layerOrShoe = 'Training Sneakers';
  }

  const topWhy =
    ratios.torsoBalance === 'short_torso'
      ? 'Shorter length keeps your legs looking longer.'
      : ratios.shoulderBalance === 'broad_taper'
        ? 'Follows your shoulders neatly without adding bulk.'
        : 'Gives your upper body clean, easy structure.';

  const bottomWhy =
    ratios.lowerBalance === 'curvy_hip'
      ? 'Sits comfortably at the waist and drapes cleanly.'
      : ratios.lowerBalance === 'athletic_seat'
        ? 'Gives room through the seat and thighs.'
        : 'Creates a clean, balanced line down to your shoes.';

  const outerwearWhy =
    ratios.torsoBalance === 'short_torso'
      ? 'Hits near your hip so it keeps your shape balanced.'
      : 'Layers cleanly over tees and shirts without feeling boxy.';

  const stylingTip =
    ratios.torsoBalance === 'long_torso'
      ? 'Tuck the front of your top in slightly to lengthen your legs.'
      : ratios.torsoBalance === 'short_torso'
        ? 'Wear your top untucked with a clean hem near the hip bone.'
        : 'Pair a lighter top with darker pants for an easy balanced look.';

  return {
    headline: 'Simple, flattering pieces matched to your proportions.',
    bestPieces: [
      {
        name: topName,
        category: 'top',
        why: topWhy,
        cutTag: ratios.torsoBalance === 'short_torso' ? 'Boxy / Short' : 'Balanced Fit',
      },
      {
        name: bottomName,
        category: 'bottom',
        why: bottomWhy,
        cutTag: ratios.lowerBalance === 'curvy_hip' ? 'Wide Fit' : 'Straight Fit',
      },
      {
        name: outerwearName,
        category: 'outerwear',
        why: outerwearWhy,
        cutTag: 'Easy Layer',
      },
    ],
    colorPalette,
    elevateFormula: {
      title: formulaTitle,
      top: topName,
      bottom: bottomName,
      layerOrShoe,
      stylingTip,
    },
    topSizes,
    bottomSizes,
    ratios,
    source: 'local_fallback',
    fallbackReason,
  };
}

/**
 * Calls APTUM's server-side Gemini AI Stylist (`/api/ai-stylist`) and falls back
 * gracefully to simple local proportion picks if Gemini is unavailable.
 */
export async function generateStyleElevation(
  lockOrProfile: MeasurementLock | FitProfile,
  prefs: StylePreferences,
  dynamicOffsets?: DynamicBrandOffsetState
): Promise<StyleElevationResult> {
  const lock: MeasurementLock =
    'profile_id' in lockOrProfile ? fitProfileToMeasurementLock(lockOrProfile) : lockOrProfile;
  const ratios = calculateBodyRatios(lock);
  const topSizes = translateSizeAcrossBrands(lock, 'tops', dynamicOffsets);
  const bottomSizes = translateSizeAcrossBrands(lock, 'bottoms', dynamicOffsets);

  try {
    const resp = await fetch('/api/ai-stylist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lock,
        ratios: {
          shoulderToWaist: ratios.shoulderToWaist,
          torsoToInseam: ratios.torsoToInseam,
          hipToWaist: ratios.hipToWaist,
        },
        styleVibe: prefs.styleVibe,
        occasion: prefs.occasion,
      }),
    });

    if (!resp.ok) {
      return buildLocalStyleElevation(
        lock,
        prefs,
        dynamicOffsets,
        'Showing instant style picks for your proportions.'
      );
    }

    const data = (await resp.json()) as {
      ok?: boolean;
      blueprint?: {
        headline: string;
        bestPieces: StyleElevationPiece[];
        colorPalette: StyleColorSwatch[];
        elevateFormula: {
          title: string;
          top: string;
          bottom: string;
          layerOrShoe: string;
          stylingTip: string;
        };
      };
    };

    if (!data.ok || !data.blueprint || data.blueprint.bestPieces.length === 0) {
      return buildLocalStyleElevation(lock, prefs, dynamicOffsets);
    }

    return {
      headline: data.blueprint.headline,
      bestPieces: data.blueprint.bestPieces,
      colorPalette: data.blueprint.colorPalette,
      elevateFormula: data.blueprint.elevateFormula,
      topSizes,
      bottomSizes,
      ratios,
      source: 'gemini_ai',
    };
  } catch {
    return buildLocalStyleElevation(
      lock,
      prefs,
      dynamicOffsets,
      'Showing instant style picks for your proportions.'
    );
  }
}
