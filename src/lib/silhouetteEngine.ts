import {
  fitProfileToMeasurementLock,
  type MeasurementLock,
} from './seedFitBaselines.ts';
import type { FitProfile } from '../types/fitnote.ts';

export interface BodyProportionRatios {
  /** shoulderWidth / waist — higher indicates stronger upper-body taper */
  shoulderToWaist: number;
  /** torsoLength / inseam — lower (< 0.64) = shorter torso / longer legs; higher (> 0.70) = longer torso */
  torsoToInseam: number;
  /** hip / waist — indicates lower-body curve and taper */
  hipToWaist: number;
  /** chest / waist — upper-body athletic drop */
  chestToWaist: number;
  /** Human-friendly frame archetypes (zero clinical jargon) */
  torsoBalance: 'short_torso' | 'balanced_torso' | 'long_torso';
  shoulderBalance: 'broad_taper' | 'balanced_frame' | 'lean_straight';
  lowerBalance: 'curvy_hip' | 'athletic_seat' | 'streamlined_leg';
}

export interface SilhouetteProfileSummary {
  ratios: BodyProportionRatios;
  headlineInsight: string;
  topInsight: string;
  bottomInsight: string;
  outerwearInsight: string;
  bestCuts: string[];
}

export interface GarmentSilhouetteMatch {
  silhouetteMatchScore: number; // 0..100
  insight: string;
  ratios: BodyProportionRatios;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Calculates key tailoring body ratios (`shoulderToWaist`, `torsoToInseam`, `hipToWaist`,
 * `chestToWaist`) directly from an ISO 8559 MeasurementLock.
 */
export function calculateBodyRatios(
  lockOrProfile: MeasurementLock | FitProfile
): BodyProportionRatios {
  const lock: MeasurementLock =
    'profile_id' in lockOrProfile ? fitProfileToMeasurementLock(lockOrProfile) : lockOrProfile;

  const safeWaist = Math.max(50, lock.waist);
  const safeInseam = Math.max(55, lock.inseam);

  const shoulderToWaist = round2(lock.shoulderWidth / safeWaist);
  const torsoToInseam = round2(lock.torsoLength / safeInseam);
  const hipToWaist = round2(lock.hip / safeWaist);
  const chestToWaist = round2(lock.chest / safeWaist);

  const torsoBalance: BodyProportionRatios['torsoBalance'] =
    torsoToInseam < 0.645
      ? 'short_torso'
      : torsoToInseam > 0.705
        ? 'long_torso'
        : 'balanced_torso';

  const shoulderBalance: BodyProportionRatios['shoulderBalance'] =
    shoulderToWaist >= 0.56 || chestToWaist >= 1.24
      ? 'broad_taper'
      : shoulderToWaist <= 0.50 && chestToWaist <= 1.15
        ? 'lean_straight'
        : 'balanced_frame';

  const lowerBalance: BodyProportionRatios['lowerBalance'] =
    hipToWaist >= 1.28
      ? 'curvy_hip'
      : hipToWaist >= 1.17
        ? 'athletic_seat'
        : 'streamlined_leg';

  return {
    shoulderToWaist,
    torsoToInseam,
    hipToWaist,
    chestToWaist,
    torsoBalance,
    shoulderBalance,
    lowerBalance,
  };
}

/**
 * Generates crisp, positive, zero-jargon silhouette insights for a user's Fit Passport.
 */
export function buildSilhouetteProfileSummary(
  lockOrProfile: MeasurementLock | FitProfile
): SilhouetteProfileSummary {
  const ratios = calculateBodyRatios(lockOrProfile);
  const isWomen =
    ('department' in lockOrProfile && lockOrProfile.department === 'Women');

  let topInsight: string;
  if (ratios.torsoBalance === 'short_torso') {
    topInsight = 'Boxy cropped tees and clean hems flatter your shorter torso and elongate your legs.';
  } else if (ratios.torsoBalance === 'long_torso') {
    topInsight = 'Cropped jackets and tucked knits break up your torso line and add instant balance.';
  } else if (ratios.shoulderBalance === 'broad_taper') {
    topInsight = 'Tailored tees and open-collar shirts highlight your natural shoulder taper cleanly.';
  } else if (ratios.shoulderBalance === 'lean_straight') {
    topInsight = 'Structured heavyweight tees and crisp overshirts add effortless shoulder presence.';
  } else {
    topInsight = 'Clean regular-cut tees and structured shirts mirror your balanced frame.';
  }

  let bottomInsight: string;
  if (ratios.lowerBalance === 'curvy_hip') {
    bottomInsight = 'High-rise wide-leg and softly pleated trousers glide over your hips without waist gaping.';
  } else if (ratios.lowerBalance === 'athletic_seat') {
    bottomInsight = 'Relaxed straight-leg trousers balance your thigh-to-ankle ratio cleanly.';
  } else if (ratios.torsoBalance === 'long_torso') {
    bottomInsight = 'Mid-to-high-rise straight trousers visually lengthen your leg line.';
  } else {
    bottomInsight = 'Straight-leg and gently tapered trousers keep your silhouette sharp from hip to hem.';
  }

  let outerwearInsight: string;
  if (ratios.torsoBalance === 'short_torso') {
    outerwearInsight = 'Hip-skimming bombers and cropped overshirts preserve your natural leg length.';
  } else if (ratios.shoulderBalance === 'broad_taper') {
    outerwearInsight = 'Unstructured blazers and soft-shoulder jackets drape smoothly without bulk.';
  } else {
    outerwearInsight = 'Clean mid-thigh coats and crisp boxy overshirts frame your shoulders effortlessly.';
  }

  const bestCuts: string[] = [];
  if (ratios.torsoBalance === 'short_torso') {
    bestCuts.push('Boxy Cropped Tee', 'Mid-Rise Straight Leg', 'Cropped Bomber');
  } else if (ratios.torsoBalance === 'long_torso') {
    bestCuts.push('High-Rise Straight Trouser', 'Cropped Overshirt', 'Tucked Knit Polo');
  } else if (ratios.shoulderBalance === 'broad_taper') {
    bestCuts.push(isWomen ? 'Soft V-Neck Knit' : 'Fitted Ribbed Tee', 'Relaxed Straight Trouser', 'Unstructured Blazer');
  } else if (ratios.lowerBalance === 'curvy_hip') {
    bestCuts.push('High-Rise Wide Leg', 'Fitted Waist Knit', 'A-Line Midi');
  } else {
    bestCuts.push('Heavyweight Boxy Tee', 'Relaxed Straight Jean', 'Structured Overshirt');
  }

  const headlineInsight =
    ratios.torsoBalance === 'short_torso'
      ? 'Boxy cropped tops flatter your shorter torso while mid-rise straight legs keep your proportions crisp.'
      : ratios.lowerBalance === 'athletic_seat'
        ? 'Relaxed straight-leg bottoms balance your thigh-to-ankle ratio and pair effortlessly with clean tops.'
        : ratios.shoulderBalance === 'broad_taper'
          ? 'Clean-shouldered tees and straight trousers accentuate your natural V-taper effortlessly.'
          : topInsight;

  return {
    ratios,
    headlineInsight,
    topInsight,
    bottomInsight,
    outerwearInsight,
    bestCuts,
  };
}

/**
 * Scores a specific garment against the user's anthropometric ratios and returns a
 * single positive, empowering 1-line insight plus a 0–100 `silhouetteMatchScore`.
 */
export function evaluateGarmentSilhouette(
  lockOrProfile: MeasurementLock | FitProfile,
  garment: {
    title?: string;
    category: string;
    fitLabel?: string;
  }
): GarmentSilhouetteMatch {
  const ratios = calculateBodyRatios(lockOrProfile);
  const text = `${garment.title ?? ''} ${garment.fitLabel ?? ''} ${garment.category}`.toLowerCase();
  const isBottom = /trouser|pant|jean|short|skirt|bottom|chino|denim|cargo/i.test(text);
  const isOuterwear = /jacket|blazer|coat|overshirt|bomber|parka|trench|cardigan|outerwear/i.test(text);
  const isDress = /dress|jumpsuit|romper/i.test(text);

  let score = 84;
  let insight = 'Clean proportions that work naturally with your everyday frame.';

  if (isBottom) {
    const isWideOrBaggy = /wide|baggy|relaxed|loose|pleated|barrel|flare/i.test(text);
    const isStraight = /straight|regular|classic|tailored/i.test(text);
    const isSkinny = /skinny|super slim|spray-on/i.test(text);
    const isHighRise = /high[- ]?rise|high[- ]?waist/i.test(text);

    if (ratios.lowerBalance === 'curvy_hip') {
      if (isHighRise || isWideOrBaggy) {
        score = 95;
        insight = 'High-rise relaxed drape flatters your waist-to-hip curve with zero pulling.';
      } else if (isStraight) {
        score = 90;
        insight = 'Straight-leg lines balance your hip proportion smoothly from seat to hem.';
      } else if (isSkinny) {
        score = 76;
        insight = 'A sleek contoured leg — sizing for hip ease keeps it comfortable all day.';
      }
    } else if (ratios.lowerBalance === 'athletic_seat') {
      if (isStraight || isWideOrBaggy) {
        score = 95;
        insight = 'Relaxed straight-leg balances your thigh-to-ankle ratio effortlessly.';
      } else if (isSkinny) {
        score = 74;
        insight = 'A trim silhouette — consider a straighter cut if you prefer extra thigh room.';
      }
    } else if (ratios.torsoBalance === 'long_torso' && (isHighRise || isStraight)) {
      score = 94;
      insight = 'Elevates your waistline to visually lengthen your leg line.';
    } else if (isStraight || isWideOrBaggy) {
      score = 92;
      insight = 'Relaxed straight lines give your lower half a clean, grounded drape.';
    }
  } else if (isOuterwear) {
    const isCroppedOrBoxy = /crop|boxy|bomber|overshirt|blouson|trucker/i.test(text);
    const isLong = /trench|overcoat|longline|duster/i.test(text);

    if (ratios.torsoBalance === 'short_torso' && isCroppedOrBoxy) {
      score = 96;
      insight = 'Cropped boxy proportion hits right at the hip to keep your legs looking long.';
    } else if (ratios.shoulderBalance === 'broad_taper' && /blazer|overshirt|bomber|unstructured/i.test(text)) {
      score = 93;
      insight = 'Clean shoulder line frames your upper-body taper without adding bulk.';
    } else if (isLong && ratios.torsoBalance !== 'short_torso') {
      score = 91;
      insight = 'Longer vertical drape pairs nicely with your height-to-inseam balance.';
    } else {
      score = 88;
      insight = 'Versatile layering piece that adds clean structure over tees and knits.';
    }
  } else if (isDress) {
    if (/a-line|wrap|midi|bias|satin|tiered|fit-and-flare/i.test(text)) {
      score = 94;
      insight = 'Defined waist-to-hem flow highlights your natural proportions cleanly.';
    } else {
      score = 88;
      insight = 'Effortless one-piece drape that works cleanly with your torso-to-leg ratio.';
    }
  } else {
    // Tops & Button-ups
    const isCroppedOrBoxy = /crop|boxy|short|baby tee/i.test(text);
    const isFittedOrSlim = /slim|fitted|ribbed|baby|polo|henley|tailored/i.test(text);
    const isOversized = /oversized|dropped|heavyweight|relaxed|loose|hoodie/i.test(text);

    if (ratios.torsoBalance === 'short_torso' && isCroppedOrBoxy) {
      score = 96;
      insight = 'Boxy cropped tees flatter your shorter torso without bunching at the waist.';
    } else if (ratios.shoulderBalance === 'broad_taper' && isFittedOrSlim) {
      score = 95;
      insight = 'Clean shoulder seams accentuate your athletic upper-body taper.';
    } else if (ratios.shoulderBalance === 'lean_straight' && isOversized) {
      score = 94;
      insight = 'Relaxed drape adds effortless volume across your shoulders and chest.';
    } else if (ratios.torsoBalance === 'long_torso' && isCroppedOrBoxy) {
      score = 92;
      insight = 'Shorter hem lands cleanly at the belt line to balance your torso-to-leg ratio.';
    } else if (isFittedOrSlim) {
      score = 90;
      insight = 'Trim cut follows your natural torso line for a sharp, tailored look.';
    } else if (isOversized) {
      score = 89;
      insight = 'Relaxed silhouette gives an easy, modern drape over straight or wide bottoms.';
    }
  }

  return {
    silhouetteMatchScore: Math.max(65, Math.min(99, Math.round(score))),
    insight,
    ratios,
  };
}
